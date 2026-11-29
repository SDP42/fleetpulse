"""pulse-city engine: transport-agnostic `CityProcessor.handle(raw) -> [(topic_suffix, key, event)]` (same pattern as ADR-002)."""
from __future__ import annotations

import math
import time
import uuid
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Any

from . import VERSION

IST = timezone(timedelta(hours=5, minutes=30))
CONFIG_VERSION = "city-2026-11-28.1"
INPUTS = {"vehicle.gps", "vehicle.ev", "vehicle.impact", "weather.rain", "weather.observation", "tide.observation", "driving.event"}
# Low-lying cells (synthetic reference, same ids as the main transform)
HOTSPOTS = {
    "HS-KURLA-LBS": {"name": "LBS Marg low point, Kurla", "lat": 19.0760, "lon": 72.8790, "radius_m": 700, "baseline_speed_kph": 35},
    "HS-SION-CIRCLE": {"name": "Sion circle underpass", "lat": 19.0436, "lon": 72.8642, "radius_m": 600, "baseline_speed_kph": 30},
    "HS-MILAN-SUBWAY": {"name": "Milan subway", "lat": 19.0896, "lon": 72.8410, "radius_m": 500, "baseline_speed_kph": 30},
}
FLOOD_OPEN, FLOOD_CLEAR = 0.6, 0.4
MAX_KPH, JUMP_KM, JUMP_S = 150.0, 2.0, 10.0
HEAT_ADVISE, DUTY_ADVISE_MIN, BREAK_MIN = 20.0, 150.0, 10.0


def clip(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, x))


def km(a: tuple[float, float], b: tuple[float, float]) -> float:
    dy = (a[0] - b[0]) * 111.2
    dx = (a[1] - b[1]) * 111.2 * math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot(dx, dy)


def parse(t: str) -> datetime:
    d = datetime.fromisoformat(str(t).replace("Z", "+00:00"))
    if d.tzinfo is None:
        raise ValueError("timezone required")
    return d.astimezone(timezone.utc)


def flood_score(rain_mm_h: float, tide: dict | None, probes_slow: int, probes: int) -> dict[str, float]:
    """F = 0.45·rain + 0.35·tide + 0.20·probe collapse (explainable components)."""
    rain = clip(rain_mm_h / 40)
    tide_n = 0.5
    if tide and tide.get("day_max_m") is not None and tide.get("day_min_m") is not None:
        rng = tide["day_max_m"] - tide["day_min_m"]
        hi = tide.get("next2h_max_m", tide.get("now_m"))
        tide_n = clip((hi - tide["day_min_m"]) / rng) if rng > 0.05 and hi is not None else 0.5
    probe = (probes_slow / probes) if probes >= 2 else 0.0
    return {"rain": round(rain, 3), "tide": round(tide_n, 3), "probe": round(probe, 3), "F": round(0.45 * rain + 0.35 * tide_n + 0.20 * probe, 3)}


def exposure_factor(apparent_c: float | None, us_aqi: float | None) -> float:
    heat = clip(((apparent_c or 0) - 32) / 8)
    air = clip(((us_aqi or 0) - 150) / 150)
    return max(heat, air)


# Public hospitals with trauma care (locality centroids; context only). Used to plan a golden-hour route.
HOSPITALS = {
    "KEM": ("KEM Hospital, Parel", 19.0026, 72.8414), "SION": ("LTMG (Sion) Hospital", 19.0436, 72.8616),
    "NAIR": ("BYL Nair Hospital", 18.9711, 72.8232), "COOPER": ("Cooper Hospital, Juhu", 19.1076, 72.8361),
    "RAJAWADI": ("Rajawadi Hospital, Ghatkopar", 19.0815, 72.9015), "BHABHA_K": ("Bhabha Hospital, Kurla", 19.0686, 72.8803),
    "SHATABDI": ("Shatabdi Hospital, Kandivali", 19.2079, 72.8489), "VASHI": ("NMMC Hospital, Vashi", 19.0745, 72.9978),
}
IMPACT_G = 4.0            # crash threshold (peak deceleration), or airbag deployment
AMBULANCE_KPH = 32.0      # urban emergency average with sirens (illustrative)
YIELD_RADIUS_KM = 1.2


def corridor(a: tuple[float, float], b: tuple[float, float], n: int = 12) -> list[list[float]]:
    return [[round(a[0] + (b[0] - a[0]) * i / n, 5), round(a[1] + (b[1] - a[1]) * i / n, 5)] for i in range(n + 1)]


def dist_to_path_km(p: tuple[float, float], path: list[list[float]]) -> float:
    return min(km(p, (q[0], q[1])) for q in path)


class CityProcessor:
    def __init__(self, runtime: str = "in-process") -> None:
        self.runtime = runtime
        self.seen: set[str] = set()
        self.rain = 0.0
        self.tide: dict | None = None
        self.weather: dict = {}
        self.gps: dict[str, deque] = {}  # vid → deque[(t, lat, lon, speed)]
        self.ev: dict[str, deque] = {}  # vid → deque[(t, soc)]
        self.flood: dict[str, dict] = {h: {"open": False, "above": 0, "below": 0} for h in HOTSPOTS}
        self.last_flood_eval: datetime | None = None
        self.sent: dict[str, datetime] = {}
        self.drive: dict[str, dict] = {}  # vid → {start, moving_since, last_stop_start}
        self.stopped: dict[str, deque] = {}  # vid → deque[(t, minutes)] stopped minutes in the last hour
        self.counters = {"in": 0, "processed": 0, "rejected": 0, "duplicates": 0, "invalid": 0, "out": 0}
        self.by_rule: dict[str, int] = {}
        self.ms: deque = deque(maxlen=2000)
        self.last_metrics = 0.0
        self.started = time.time()

    # ---------------------------------------------------------------- envelope
    def _out(self, topic: str, event_type: str, key: str, payload: dict, ev: dict, parents: list[str]) -> tuple[str, str, dict]:
        now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        self.by_rule[event_type] = self.by_rule.get(event_type, 0) + 1
        return (topic, key, {"schema_version": "1.0", "event_id": f"PC-{uuid.uuid4().hex[:12]}", "event_type": event_type,
                             "event_time": now, "computed_at": now, "source": "condense.pulse-city", "run_id": ev.get("run_id"),
                             "entity_id": key, "vehicle_id": payload.get("vehicle_id"), "trip_id": None, "trace_id": ev.get("trace_id"),
                             "parent_event_ids": parents[-6:], "payload": {**payload, "rule_version": VERSION, "config_version": CONFIG_VERSION,
                                                                           "requires_human_review": True, "simulated": True}})

    def _once(self, key: str, now: datetime, every: timedelta) -> bool:
        last = self.sent.get(key)
        if last and now - last < every:
            return False
        self.sent[key] = now
        return True

    def handle(self, raw: Any) -> list[tuple[str, str, dict]]:
        t0 = time.perf_counter()
        self.counters["in"] += 1
        if not isinstance(raw, dict) or raw.get("event_type") not in INPUTS or not isinstance(raw.get("payload"), dict):
            return []  # the main transform owns validation and dead-lettering; pulse-city only reads what it needs
        key = f"{raw.get('run_id')}:{raw.get('event_id')}"
        if key in self.seen:
            self.counters["duplicates"] += 1
            return []
        self.seen.add(key)
        if len(self.seen) > 20000:
            self.seen.clear()
        try:
            now = parse(raw["event_time"])
        except Exception:
            self.counters["rejected"] += 1
            return []
        self.counters["processed"] += 1
        try:
            return self._route(raw, now, t0)
        except (KeyError, TypeError, ValueError):
            # Malformed input is the main transform's job to dead-letter (stage B); this transform just skips it.
            self.counters["invalid"] += 1
            return []

    def _route(self, raw: dict, now, t0: float) -> list[tuple[str, str, dict]]:
        et, p = raw["event_type"], raw["payload"]
        vid = raw.get("vehicle_id") or raw.get("entity_id")
        outs: list[tuple[str, str, dict]] = []
        if et == "weather.rain":
            self.rain = float(p.get("rain_mm_h") or 0)
        elif et == "weather.observation":
            self.weather = {k: p.get(k) for k in ("apparent_c", "temperature_c", "us_aqi", "rain_mm_h")}
            if p.get("rain_mm_h") is not None:
                self.rain = max(self.rain * 0.5, float(p["rain_mm_h"]))
        elif et == "tide.observation":
            self.tide = p
        elif et == "vehicle.gps":
            outs += self._gps(vid, now, p, raw)
        elif et == "vehicle.ev":
            outs += self._energy(vid, now, p, raw)
        elif et == "vehicle.impact":
            outs += self._crash(vid, now, p, raw)
        outs += self._flood(now, raw)
        self.ms.append((time.perf_counter() - t0) * 1000)
        self.counters["out"] += len(outs)
        return outs

    # ---------------------------------------------------------------- Cargo Shield + duty + heat (per vehicle)
    def _gps(self, vid: str, now: datetime, p: dict, ev: dict) -> list:
        outs = []
        lat, lon, spd = float(p["lat"]), float(p["lon"]), float(p.get("speed_kph") or 0)
        q = self.gps.setdefault(vid, deque(maxlen=20))
        if q:
            pt, plat, plon, pspd = q[-1]
            dt = (now - pt).total_seconds()
            d = km((plat, plon), (lat, lon))
            code = None
            if 0 <= dt < JUMP_S and d > JUMP_KM:  # two fixes kilometres apart at (almost) the same instant
                code = "GPS_TELEPORT"
            elif dt > 0 and d / (dt / 3600) > MAX_KPH and d > 0.3:
                code = "GPS_IMPOSSIBLE_SPEED"
            elif len(q) >= 3 and spd > 5 and all(abs(x[1] - lat) < 1e-7 and abs(x[2] - lon) < 1e-7 for x in list(q)[-3:]):
                code = "GPS_FROZEN"
            if code and self._once(f"sec:{vid}:{code}", now, timedelta(minutes=10)):
                outs += self._security(vid, code, now, ev, {"jump_km": round(d, 2), "dt_s": round(dt, 1), "reported_kph": spd})
        q.append((now, lat, lon, spd))
        # night stop: stationary 22:00–05:00 IST for more than 10 minutes
        local = now.astimezone(IST)
        if spd < 3 and (local.hour >= 22 or local.hour < 5):
            still = [x for x in q if x[3] < 3]
            if still and (now - still[0][0]) > timedelta(minutes=10) and self._once(f"sec:{vid}:NIGHT_STOP", now, timedelta(hours=1)):
                outs += self._security(vid, "NIGHT_STOP", now, ev, {"local_time": local.strftime("%H:%M")})
        # duty: continuous moving time without a ≥10 min break
        d = self.drive.setdefault(vid, {"moving_since": None, "stop_since": None})
        if spd > 5:
            d["stop_since"] = None
            d["moving_since"] = d["moving_since"] or now
        else:
            d["stop_since"] = d["stop_since"] or now
            if now - d["stop_since"] >= timedelta(minutes=BREAK_MIN):
                d["moving_since"] = None
        if d["moving_since"]:
            mins = (now - d["moving_since"]).total_seconds() / 60
            if mins > DUTY_ADVISE_MIN and self._once(f"duty:{vid}", now, timedelta(minutes=45)):
                outs.append(self._out("alerts.v1", "welfare.duty", vid, {"vehicle_id": vid, "continuous_driving_min": round(mins),
                                     "advice": "Break suggested: 10 minutes at the next safe stop.", "kind": "advisory"}, ev, [ev["event_id"]]))
        # heat & air: minutes stopped in the last hour × exposure factor
        sq = self.stopped.setdefault(vid, deque())
        if len(q) >= 2 and spd < 3:
            sq.append((now, min(1.0, (now - q[-2][0]).total_seconds() / 60)))
        while sq and now - sq[0][0] > timedelta(hours=1):
            sq.popleft()
        f = exposure_factor(self.weather.get("apparent_c"), self.weather.get("us_aqi"))
        expo = sum(m for _, m in sq) * f * 10
        if f > 0 and expo >= HEAT_ADVISE and self._once(f"heat:{vid}", now, timedelta(minutes=30)):
            outs.append(self._out("alerts.v1", "welfare.heat", vid, {"vehicle_id": vid, "exposure_index": round(expo, 1),
                                 "apparent_c": self.weather.get("apparent_c"), "us_aqi": self.weather.get("us_aqi"),
                                 "stopped_min_last_hour": round(sum(m for _, m in sq), 1),
                                 "advice": "Cool-down suggested: shaded rest at the nearest hub or charger. Advisory, not a medical assessment.",
                                 "kind": "advisory"}, ev, [ev["event_id"]]))
        return outs

    def _energy(self, vid: str, now: datetime, p: dict, ev: dict) -> list:
        q = self.ev.setdefault(vid, deque(maxlen=20))
        soc = p.get("soc_pct")
        outs = []
        if soc is not None:
            q.append((now, float(soc)))
            g = self.gps.get(vid)
            stationary = bool(g) and all(x[3] < 3 for x in list(g)[-3:]) and len(g) >= 3
            old = [x for x in q if now - x[0] <= timedelta(minutes=5)]
            if stationary and old and old[0][1] - float(soc) >= 3 and self._once(f"sec:{vid}:ENERGY_DRAIN", now, timedelta(minutes=15)):
                outs += self._security(vid, "ENERGY_DRAIN_STATIONARY", now, ev, {"soc_drop_pct": round(old[0][1] - float(soc), 1), "window_min": 5})
        return outs

    def _security(self, vid: str, code: str, now: datetime, ev: dict, evidence: dict) -> list:
        payload = {"vehicle_id": vid, "code": code, "evidence": evidence, "kind": "security",
                   "note": "Cargo Shield: physics or pattern check on fleet telemetry. Simulated; review before acting."}
        return [self._out("alerts.v1", "security.alert", vid, payload, ev, [ev["event_id"]]),
                self._out("workflow.v1", "partner.request", f"insurer:{vid}:{code}", {"party": "insurer", "verb": "security_review",
                          "vehicle_id": vid, "trip_id": f"{vid}:{code}", "delivery_id": None, "reason_codes": [code],
                          "evidence_event_ids": [ev["event_id"]], "risk": None}, ev, [ev["event_id"]])]

    # ---------------------------------------------------------------- Golden-Hour crash response
    def _crash(self, vid: str, now: datetime, p: dict, ev: dict) -> list:
        """Impact → incident → nearest trauma hospital → golden-hour clock → corridor → yield advisories → sealed FNOL."""
        g = float(p.get("g_peak") or 0)
        if g < IMPACT_G and not p.get("airbag"):
            return []
        if not self._once(f"crash:{vid}", now, timedelta(minutes=10)):
            return []
        trail = list(self.gps.get(vid, ()))
        lat, lon = p.get("lat"), p.get("lon")
        if lat is None and trail:
            lat, lon = trail[-1][1], trail[-1][2]
        if lat is None:
            return []
        scene = (float(lat), float(lon))
        hid, (hname, hlat, hlon) = min(HOSPITALS.items(), key=lambda kv: km(scene, (kv[1][1], kv[1][2])))
        to_hosp_km = km(scene, (hlat, hlon)) * 1.35  # urban detour factor
        dispatch_min, reach_min = 2.0, to_hosp_km / AMBULANCE_KPH * 60  # ambulance starts at the hospital
        golden_used = dispatch_min + reach_min * 2 + 8  # out + back + 8 min on scene
        sev = "critical" if p.get("airbag") or g >= 7 else "serious"
        path = corridor((hlat, hlon), scene)
        incident_id = f"INC-{vid}-{now.strftime('%H%M%S')}"
        sealed = [e for e in (ev.get("parent_event_ids") or [])] + [ev["event_id"]]
        payload = {"incident_id": incident_id, "vehicle_id": vid, "severity": sev, "g_peak": g, "airbag": bool(p.get("airbag")),
                   "speed_before_kph": p.get("speed_before_kph"), "lat": scene[0], "lon": scene[1],
                   "hospital": {"id": hid, "name": hname, "lat": hlat, "lon": hlon, "km": round(to_hosp_km, 1)},
                   "golden_hour": {"dispatch_min": dispatch_min, "ambulance_eta_min": round(dispatch_min + reach_min, 1),
                                   "to_hospital_min": round(golden_used, 1), "within_golden_hour": golden_used <= 60,
                                   "deadline": (now + timedelta(minutes=60)).isoformat().replace("+00:00", "Z")},
                   "corridor": path, "kind": "emergency",
                   "note": "Simulated incident. Real emergencies go to 108/112; this models the coordination only."}
        outs = [self._out("alerts.v1", "emergency.incident", incident_id, payload, ev, [ev["event_id"]]),
                self._out("workflow.v1", "partner.request", f"ambulance:{incident_id}", {"party": "ambulance", "verb": "dispatch",
                          "hotspot_id": incident_id, "vehicle_id": vid, "trip_id": incident_id, "delivery_id": None,
                          "lat": scene[0], "lon": scene[1], "hospital": hname, "eta_min": payload["golden_hour"]["ambulance_eta_min"],
                          "reason_codes": ["CRASH_DETECTED"], "evidence_event_ids": [ev["event_id"]], "risk": None}, ev, [ev["event_id"]]),
                self._out("workflow.v1", "partner.request", f"insurer:{vid}:CRASH", {"party": "insurer", "verb": "fnol",
                          "vehicle_id": vid, "trip_id": f"{vid}:CRASH", "delivery_id": None, "reason_codes": ["CRASH_DETECTED", sev.upper()],
                          "evidence_event_ids": sealed[-6:], "risk": None, "g_peak": g}, ev, [ev["event_id"]])]
        # every other van near the corridor gets a yield / hold advisory (drivers keep the corridor clear)
        for other, q in self.gps.items():
            if other == vid or not q:
                continue
            _, olat, olon, _spd = q[-1]
            d = dist_to_path_km((olat, olon), path)
            if d <= YIELD_RADIUS_KM:
                outs.append(self._out("alerts.v1", "emergency.yield", other, {"vehicle_id": other, "incident_id": incident_id,
                                      "distance_km": round(d, 2), "advice": "Ambulance corridor nearby: keep left, do not block junctions, hold if stopped.",
                                      "kind": "emergency"}, ev, [ev["event_id"]]))
        return outs

    # ---------------------------------------------------------------- flood risk per hotspot (every 60 s of event time)
    def _flood(self, now: datetime, ev: dict) -> list:
        if self.last_flood_eval and now - self.last_flood_eval < timedelta(seconds=60):
            return []
        self.last_flood_eval = now
        outs = []
        for hid, h in HOTSPOTS.items():
            probes = slow = 0
            for vid, q in self.gps.items():
                last = q[-1]
                if now - last[0] > timedelta(minutes=5) or km((last[1], last[2]), (h["lat"], h["lon"])) * 1000 > h["radius_m"]:
                    continue
                probes += 1
                slow += last[3] < 0.3 * h["baseline_speed_kph"]
            comp = flood_score(self.rain, self.tide, slow, probes)
            st = self.flood[hid]
            if comp["F"] >= FLOOD_OPEN:
                st["above"] += 1
                st["below"] = 0
            elif comp["F"] < FLOOD_CLEAR:
                st["below"] += 1
                st["above"] = 0
            payload = {"hotspot_id": hid, "name": h["name"], "lat": h["lat"], "lon": h["lon"], "components": comp,
                       "probes": probes, "rain_mm_h": self.rain, "tide_now_m": (self.tide or {}).get("now_m"),
                       "tide_next2h_max_m": (self.tide or {}).get("next2h_max_m"), "kind": "flood"}
            if not st["open"] and st["above"] >= 2:
                st["open"] = True
                outs.append(self._out("alerts.v1", "flood.risk", hid, payload, ev, [ev["event_id"]]))
                outs.append(self._out("workflow.v1", "partner.request", f"city:{hid}:risk", {"party": "city", "verb": "flood_risk", "hotspot_id": f"{hid}:risk",
                                      "status": "open", "name": f"{h['name']} · tide + rain risk", "lat": h["lat"], "lon": h["lon"],
                                      "confidence": comp["F"], "distinct_vehicles": probes, "rain_mm_h": self.rain}, ev, [ev["event_id"]]))
            elif st["open"] and st["below"] >= 3:
                st["open"] = False
                outs.append(self._out("alerts.v1", "flood.risk_cleared", hid, payload, ev, [ev["event_id"]]))
        return outs

    # ---------------------------------------------------------------- metrics (same event type as the main transform)
    def metrics_due(self) -> tuple[str, str, dict] | None:
        wall = time.time()
        if wall - self.last_metrics < 5:
            return None
        self.last_metrics = wall
        xs = sorted(self.ms)
        p95 = round(xs[min(len(xs) - 1, int(0.95 * len(xs)))], 3) if xs else None
        now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        return ("state.v1", "pipeline", {"schema_version": "1.0", "event_id": f"PM-pulse-city-{uuid.uuid4().hex[:8]}", "event_type": "pipeline.metrics",
                                         "event_time": now, "clock": "wall", "entity_id": "pulse-city", "source": f"pulse-city@{self.runtime}",
                                         "payload": {"transform": "pulse-city", "transform_version": VERSION, "config_version": CONFIG_VERSION,
                                                     "runtime": self.runtime, "counters": dict(self.counters), "by_rule": dict(self.by_rule),
                                                     "p95_ms": p95, "uptime_s": round(wall - self.started, 1)}})
