"""Local streaming loop: seeded generator → processor (Condense stages) → projector → WebSocket.

In `kafka` mode the generator publishes to Kafka and Condense runs the processor; this module then only
drives the scenario clock. In `local` mode everything runs in-process so the app works offline.
"""
from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from fleetpulse_generator.scenario import IST, build_s1, malformed_samples, scenario_start
from fleetpulse_processor.engine import Processor
from pulse_city.engine import CityProcessor

from . import projector
from .config import settings
from .hub import hub

INPUT_TOPIC = {"vehicle": "raw.vehicle.v1", "driving": "raw.vehicle.v1", "delivery": "raw.ops.v1",
               "action": "raw.ops.v1", "road": "raw.infra.v1", "zone": "raw.infra.v1", "charger": "raw.infra.v1",
               "weather": "raw.context.v1", "tide": "raw.context.v1", "customer": "raw.ops.v1"}


def input_topic(event_type: str) -> str:
    return INPUT_TOPIC.get(event_type.split(".")[0], "raw.ops.v1")


class Simulator:
    def __init__(self) -> None:
        self.task: asyncio.Task | None = None
        self.errors: list[str] = []
        self.reset(disruption=True)

    # ---------------------------------------------------------------- control
    def reset(self, run_id: str | None = None, disruption: bool = True, seed: int = 17, keep_task: bool = False) -> None:
        if not keep_task:
            if self.task and not self.task.done():
                self.task.cancel()
            self.task = None  # a cancelled task is not "done" until the loop yields; start fresh
        # every run gets its own id so replays never collide with persisted history (spec: replay changes run ID)
        self.run_id = run_id or f"{'S1' if disruption else 'B1'}-{uuid.uuid4().hex[:5].upper()}"
        if hasattr(self, "city"):  # fresh pulse-city state per run: the sim clock restarts at 10:00, so old dedupe would suppress
            self.city = CityProcessor(runtime="in-process")
        self.disruption = disruption
        self.seed = seed
        self.start = scenario_start()
        self.events = build_s1(self.run_id, seed=seed, start=self.start, disruption=disruption)
        self.idx = 0
        self.sim_t = 0.0
        self.paused = False
        self.speed = settings.sim_speed
        self.processor = Processor()
        self.processor.meter.runtime = "in-process"  # honest label: same code, running inside the API process
        self.city = CityProcessor(runtime="in-process")  # second transform (pulse-city), same rule: in-process until deployed
        self.finished = False
        self.pending: list[dict[str, Any]] = []
        from .integrations.sandbox import STORE  # a new run starts a clean partner world
        for items in STORE.values():
            items.clear()

    @property
    def clock(self) -> datetime:
        return self.start + timedelta(seconds=self.sim_t)

    def status(self) -> dict[str, Any]:
        return {"run_id": self.run_id, "mode": settings.mode, "disruption": self.disruption, "seed": self.seed,
                "sim_t": round(self.sim_t, 1), "clock_ist": self.clock.astimezone(IST).strftime("%H:%M:%S"),
                "clock_utc": self.clock.astimezone(timezone.utc).isoformat(), "paused": self.paused,
                "speed": self.speed, "progress": self.idx / max(1, len(self.events)), "finished": self.finished,
                "counters": self.processor.counters}

    def ensure_running(self) -> None:
        """Start the loop, or restart it if it ever died (called from /api/health as a watchdog)."""
        if self.task and self.task.done() and not self.task.cancelled():
            exc = self.task.exception()
            if exc:
                self.errors.append(f"loop died: {type(exc).__name__}: {str(exc)[:120]}")
        if not self.task or self.task.done():
            self.task = asyncio.create_task(self._loop())

    def inject(self, ev: dict[str, Any]) -> None:
        """Queue an out-of-band event (dispatcher action, malformed sample) at the current scenario time."""
        ev.setdefault("event_time", self.clock.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"))
        ev.setdefault("run_id", self.run_id)
        self.pending.append(ev)

    def inject_malformed(self) -> None:
        for ev in malformed_samples(self.run_id):
            ev["event_id"] = f"{ev['event_id']}-{uuid.uuid4().hex[:4]}"
            self.inject(ev)

    # ---------------------------------------------------------------- loop
    async def _city(self, ev: dict[str, Any]) -> None:
        """pulse-city in-process — only while no deployed pulse-city has reported metrics in the last 30 s."""
        import time as _t
        if settings.mode == "kafka":
            fresh = [v for k, v in projector.pipeline.get("transforms", {}).items()
                     if k.startswith("pulse-city@") and not k.endswith("@in-process") and _t.time() - v["at"] < 30]
            if fresh:
                return
        outs = self.city.handle(ev)
        pm = self.city.metrics_due()
        if pm:
            outs.append(pm)
        for out_topic, _key, out in outs:
            await projector.project(self.run_id, out_topic, out)

    async def _feed(self, ev: dict[str, Any]) -> None:
        import time
        t0 = time.perf_counter()
        try:
            await self._city(ev)
        except Exception:  # pulse-city is a side transform: its failure must never stop the main processor from
            import logging  # seeing (and, if malformed, dead-lettering) the record — but it must be visible
            logging.getLogger("pulse-city").exception("in-process pulse-city failed on %s", ev.get("event_type"))
        topic = input_topic(ev.get("event_type", ""))
        await projector.record_input(self.run_id, topic, ev)
        if settings.mode == "kafka":
            # Inputs go to Condense; trip state comes back on the output topics (kafka_bridge consumer).
            # The local processor only keeps a raw telemetry cache (positions, battery) for maps; its outputs are discarded.
            from .kafka_bridge import bridge
            bridge.produce(topic, str(ev.get("vehicle_id") or ev.get("entity_id")), ev)
            outs = self.processor.handle(ev)
            # Failover: if Condense hasn't delivered outputs for 8 s, project the identical local processor's outputs
            # so operators never stare at an empty screen. Marked in /api/health; Kafka takes over when it flows again.
            import time as _t
            stale = _t.time() - bridge.stats.get("last_consumed_at", 0) > 8
            bridge.stats["fallback"] = stale
            if stale:
                for out_topic, _key, out in outs:
                    await projector.project(self.run_id, out_topic, out)
                pm = self.processor.metrics_due()
                if pm:
                    await projector.project(self.run_id, pm[0], pm[2])
            return
        outs = self.processor.handle(ev)
        pm = self.processor.metrics_due()
        if pm:
            outs.append(pm)
        t1 = time.perf_counter()
        for out_topic, _key, out in outs:
            await projector.project(self.run_id, out_topic, out)
        projector.observe(ev.get("event_type", "?"), ev.get("event_time"), (t1 - t0) * 1000,
                          (time.perf_counter() - t0) * 1000, self.clock)

    async def _live_weather(self) -> None:
        """Real live conditions from Open-Meteo (weather + air quality) as a context event in the stream."""
        import uuid
        from .integrations.realworld import air_quality, weather
        w, aq = await asyncio.gather(asyncio.to_thread(weather, 19.076, 72.879), asyncio.to_thread(air_quality, 19.076, 72.879))
        if w.get("source") != "open-meteo":
            return
        payload = {k: v for k, v in {"temperature_c": w.get("temperature_c"), "apparent_c": w.get("apparent_c"),
                                     "rain_mm_h": w.get("rain_mm_h"), "wind_kmh": w.get("wind_kmh"),
                                     "weather_code": w.get("weather_code"), "pm2_5": aq.get("pm2_5"), "us_aqi": aq.get("us_aqi"),
                                     "observed_local": w.get("time_local"), "attribution": "Weather data by Open-Meteo.com"}.items() if v is not None}
        self.inject({"schema_version": "1.0", "event_id": f"OM-{uuid.uuid4().hex[:10]}", "event_type": "weather.observation",
                     "source": "open-meteo (live)", "entity_id": "MUMBAI", "trace_id": "OM-live", "payload": payload})
        from .integrations.realworld import tide
        td = await asyncio.to_thread(tide, 18.95, 72.82)
        if td.get("source") == "open-meteo-marine":
            self.inject({"schema_version": "1.0", "event_id": f"OMT-{uuid.uuid4().hex[:10]}", "event_type": "tide.observation",
                         "source": "open-meteo marine (live)", "entity_id": "MUMBAI-COAST", "trace_id": "OM-tide",
                         "payload": {k: td[k] for k in ("now_m", "next2h_max_m", "day_min_m", "day_max_m", "observed_local", "attribution") if k in td}})

    async def _loop(self) -> None:
        tick = 0.25
        await hub.publish("sim", self.status())
        last_weather = 0.0
        finished_at: float | None = None
        while True:
            now_wall = asyncio.get_running_loop().time()
            if settings.live_weather_s and now_wall - last_weather > settings.live_weather_s:
                last_weather = now_wall
                asyncio.create_task(self._live_weather())
            if self.finished and settings.sim_autoloop_s:
                finished_at = finished_at or now_wall
                if now_wall - finished_at > settings.sim_autoloop_s:  # continuous live feed: start the next run
                    speed, finished_at = self.speed, None
                    self.reset(disruption=True, keep_task=True)  # called from inside the loop: never cancel ourselves
                    self.speed = speed
                    await hub.publish("sim", self.status())
            await asyncio.sleep(tick)
            while self.pending:
                await self._safe_feed(self.pending.pop(0))
            if self.paused:
                continue
            self.sim_t += tick * self.speed
            while self.idx < len(self.events) and self.events[self.idx][0] <= self.sim_t:
                ev = self.events[self.idx][1]
                self.idx += 1  # advance first: a failing event is skipped, never retried forever
                await self._safe_feed(ev)
            if self.idx >= len(self.events) and not self.finished:
                self.finished = True
            if int(self.sim_t / tick) % 4 == 0:
                await hub.publish("sim", self.status())
                try:
                    from .automation import engine as automation
                    await automation.tick()
                except Exception as e:  # automation must never stop the live feed
                    self.errors.append(f"automation: {type(e).__name__}: {str(e)[:120]}")

    async def _safe_feed(self, ev: dict[str, Any]) -> None:
        """One bad event (or a transient broker/DB error) is logged and skipped; the live feed keeps running."""
        try:
            await self._feed(ev)
        except Exception as e:
            import logging
            logging.getLogger("fleetpulse.sim").exception("feed failed for %s", ev.get("event_type"))
            self.errors.append(f"{ev.get('event_type')}: {type(e).__name__}: {str(e)[:120]}")
            del self.errors[:-20]


sim = Simulator()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
