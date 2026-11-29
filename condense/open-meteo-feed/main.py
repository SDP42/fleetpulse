"""open-meteo-feed: Condense custom input connector. Live Mumbai weather, air quality and tide from Open-Meteo
(CC BY 4.0, no key) published as weather.observation / tide.observation on raw.context.v1 every POLL_S seconds.
pulse-city uses them for flood risk; the processor keeps them as context. Fails soft: no data, no event.

Every HEARTBEAT_S (20 s) it also publishes a `pipeline.metrics` heartbeat on state.v1 so the app's /flow canvas can
show the connector as live and where it runs (FP_RUNTIME=condense on the Condense deployment).

Env: KAFKA_BOOTSTRAP_SERVERS, KAFKA_USERNAME, KAFKA_PASSWORD, TOPIC_PREFIX (e.g. outliers_), POLL_S (default 300),
FP_RUNTIME (default condense).
"""
from __future__ import annotations

import json
import logging
import os
import sys
import time
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone

from confluent_kafka import Producer

log = logging.getLogger("open-meteo-feed")
LAT, LON, COAST = 19.076, 72.879, (18.95, 72.82)
UA = {"User-Agent": "fleetpulse-hackathon/0.1 (educational, low volume)"}
NAME, VERSION, HEARTBEAT_S = "open-meteo-feed", "1.0.3", 20.0

# Rulebook §07 "plan for reconnects": same client hardening as the transforms (bounded reconnect backoff, idempotent
# lz4 producer with retries), so a broker blip on the shared cluster never kills the connector.
CLIENT = {"reconnect.backoff.ms": 500, "reconnect.backoff.max.ms": 10000, "socket.keepalive.enable": True}
PRODUCER = {"enable.idempotence": True, "linger.ms": 50, "compression.type": "lz4", "retries": 10, "retry.backoff.ms": 300}


def env(*names, default=None):
    return next((os.environ[n] for n in names if os.environ.get(n)), default)


def get(url: str, **params) -> dict:
    req = urllib.request.Request(f"{url}?{urllib.parse.urlencode(params)}", headers=UA)
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.load(r)


def observations() -> list[dict]:
    out, now = [], datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    base = {"schema_version": "1.0", "event_time": now, "source": "open-meteo@condense"}
    try:
        c = get("https://api.open-meteo.com/v1/forecast", latitude=LAT, longitude=LON, timezone="Asia/Kolkata",
                current="precipitation,rain,temperature_2m,apparent_temperature,weather_code,wind_speed_10m")["current"]
        aq = get("https://air-quality-api.open-meteo.com/v1/air-quality", latitude=LAT, longitude=LON, current="pm2_5,us_aqi")["current"]
        p = {"temperature_c": c.get("temperature_2m"), "apparent_c": c.get("apparent_temperature"),
             "rain_mm_h": c.get("rain") or c.get("precipitation") or 0.0, "wind_kmh": c.get("wind_speed_10m"),
             "weather_code": c.get("weather_code"), "pm2_5": aq.get("pm2_5"), "us_aqi": aq.get("us_aqi"),
             "observed_local": c.get("time"), "attribution": "Weather data by Open-Meteo.com"}
        out.append({**base, "event_id": f"OMC-{uuid.uuid4().hex[:10]}", "event_type": "weather.observation", "entity_id": "MUMBAI",
                    "trace_id": "OM-condense", "payload": {k: v for k, v in p.items() if v is not None}})
    except Exception as e:  # noqa: BLE001 — fail soft, log the type only
        log.warning("weather unavailable: %s", type(e).__name__)
    try:
        h = get("https://marine-api.open-meteo.com/v1/marine", latitude=COAST[0], longitude=COAST[1],
                hourly="sea_level_height_msl", timezone="Asia/Kolkata", forecast_days=2)["hourly"]
        nowl = time.strftime("%Y-%m-%dT%H:00", time.gmtime(time.time() + 19800))
        i = next((k for k, t in enumerate(h["time"]) if t >= nowl), 0)
        day = [v for v in h["sea_level_height_msl"][i:i + 24] if v is not None]
        nxt = [v for v in h["sea_level_height_msl"][i:i + 3] if v is not None]
        if day:
            out.append({**base, "event_id": f"OMT-{uuid.uuid4().hex[:10]}", "event_type": "tide.observation", "entity_id": "MUMBAI-COAST",
                        "trace_id": "OM-condense", "payload": {"now_m": h["sea_level_height_msl"][i], "next2h_max_m": max(nxt) if nxt else None,
                                                               "day_min_m": min(day), "day_max_m": max(day), "observed_local": h["time"][i],
                                                               "attribution": "Weather data by Open-Meteo.com (Copernicus Marine)"}})
    except Exception as e:  # noqa: BLE001
        log.warning("tide unavailable: %s", type(e).__name__)
    return out


def heartbeat(runtime: str, counters: dict, started: float, poll_s: float) -> dict:
    """pipeline.metrics for the /flow canvas: same envelope the transforms use, no data, no secrets."""
    now = time.time()
    return {"schema_version": "1.0", "event_id": f"PM-{NAME}-{uuid.uuid4().hex[:8]}", "event_type": "pipeline.metrics",
            "event_time": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"), "clock": "wall", "entity_id": NAME,
            "source": f"{NAME}@{runtime}",
            "payload": {"transform": NAME, "kind": "input connector", "transform_version": VERSION, "runtime": runtime,
                        "counters": dict(counters), "poll_s": poll_s, "inputs": [], "outputs": ["raw.context.v1"],
                        "uptime_s": round(now - started, 1)}}


def send(prod, topic: str, key: str, ev: dict) -> None:
    """Produce without ever crashing: a full local queue is drained and retried once, then the record is dropped."""
    body = json.dumps(ev, separators=(",", ":"))
    try:
        prod.produce(topic, key=key, value=body)
    except BufferError:
        prod.flush(5)
        try:
            prod.produce(topic, key=key, value=body)
        except BufferError:
            log.warning("producer queue full, dropped %s", ev.get("event_type"))
    prod.poll(0)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
    prefix, poll = env("TOPIC_PREFIX", "FP_KAFKA_PREFIX", default=""), float(env("POLL_S", default="300"))
    conf = {"bootstrap.servers": env("KAFKA_BOOTSTRAP_SERVERS", "FP_KAFKA_BOOTSTRAP"),
            "security.protocol": env("KAFKA_SECURITY_PROTOCOL", default="SASL_PLAINTEXT")}
    if conf["security.protocol"].startswith("SASL"):
        conf.update({"sasl.mechanism": env("KAFKA_SASL_MECHANISM", default="SCRAM-SHA-512"),
                     "sasl.username": env("KAFKA_USERNAME", "FP_KAFKA_USERNAME"), "sasl.password": env("KAFKA_PASSWORD", "FP_KAFKA_PASSWORD")})
    topic, state_topic = prefix + "raw.context.v1", prefix + "state.v1"
    runtime = env("FP_RUNTIME", default="condense")
    log.info("starting: bootstrap=%s topic=%s poll=%ss runtime=%s", conf["bootstrap.servers"], topic, poll, runtime)  # never logs the password
    prod = Producer({**conf, **CLIENT, **PRODUCER, "error_cb": lambda e: log.error("kafka error: %s", e)})
    counters, started, next_poll, next_beat = {"polls": 0, "published": 0, "empty_polls": 0}, time.time(), 0.0, 0.0
    while True:
        now = time.time()
        if now >= next_poll:
            evs = observations()
            for ev in evs:
                send(prod, topic, ev["entity_id"], ev)
            counters["polls"] += 1
            counters["published"] += len(evs)
            counters["empty_polls"] += not evs
            log.info("published %d observations", len(evs))
            next_poll = now + poll
        if now >= next_beat:
            hb = heartbeat(runtime, counters, started, poll)
            send(prod, state_topic, NAME, hb)
            next_beat = now + HEARTBEAT_S
        prod.flush(10)
        time.sleep(max(1.0, min(next_poll, next_beat) - time.time()))


if __name__ == "__main__":
    main()
