"""Scenario S1 — the canonical DL-17 disruption (solution concept §13), plus background fleet traffic.

Produces (offset_seconds, event) tuples on a scenario clock that starts at 10:00 IST. Deterministic
for a given seed so a replay with a new run_id reproduces the same inputs.
"""
from __future__ import annotations

import math
import random
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))

# Synthetic Mumbai coordinates (matches the control-room map). No real vehicle traces.
ROUTES = {
    "EV-07": [(19.0728, 72.8826), (19.0680, 72.8740), (19.0660, 72.8650), (19.0590, 72.8560), (19.0520, 72.8470)],
    "EV-03": [(19.1136, 72.8697), (19.1050, 72.8680), (19.0960, 72.8640), (19.0870, 72.8600)],
    "EV-05": [(19.0771, 72.9986), (19.0700, 72.9800), (19.0620, 72.9550), (19.0550, 72.9300)],
    "EV-02": [(19.0600, 72.8900), (19.0600, 72.8900)],
    "V-03": [(19.0380, 72.8540), (19.0380, 72.8540)],
}

def _load_real_routes() -> dict:
    """Real road geometries (OSRM over OpenStreetMap, ODbL) cached by scripts/fetch_routes.py."""
    import json
    from pathlib import Path
    f = Path(__file__).resolve().parents[2] / "data" / "routes" / "mumbai_routes.json"
    if not f.exists():
        return {}
    routes = json.loads(f.read_text())["routes"]
    out = {}
    for vid, r in routes.items():
        pts = [tuple(c) for c in r["coords"]]
        cum = [0.0]
        for a, b in zip(pts, pts[1:]):
            cum.append(cum[-1] + math.dist((a[0] * 111.0, a[1] * 105.0), (b[0] * 111.0, b[1] * 105.0)))
        out[vid] = {"pts": pts, "cum": cum}
    return out


REAL = _load_real_routes()


def position_at_km(vid: str, km: float) -> tuple[float, float]:
    """Point `km` along the van's real road route (falls back to the coarse polyline)."""
    r = REAL.get(vid)
    if not r:
        return _pos(vid, km / 18.0)
    cum, pts = r["cum"], r["pts"]
    km = max(0.0, min(km, cum[-1]))
    i = next((j for j in range(1, len(cum)) if cum[j] >= km), len(cum) - 1)
    seg = cum[i] - cum[i - 1] or 1e-9
    k = (km - cum[i - 1]) / seg
    a, b = pts[i - 1], pts[i]
    return a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k


TRIP_OF = {"EV-07": ("TR-09", "DL-17"), "EV-03": ("TR-11", "DL-19"), "EV-05": ("TR-14", "DL-23")}


def scenario_start(day: datetime | None = None) -> datetime:
    d = (day or datetime.now(IST)).astimezone(IST)
    return d.replace(hour=10, minute=0, second=0, microsecond=0)


class Builder:
    def __init__(self, run_id: str, start: datetime, seed: int):
        self.run_id, self.start, self.rnd = run_id, start, random.Random(seed)
        self.n = 0
        self.items: list[tuple[float, dict]] = []

    def add(self, t: float, event_type: str, entity_id: str, payload: dict, *, vehicle_id=None, trip_id=None,
            delivery_id=None):
        self.n += 1
        eid = f"E{self.n:04d}"
        ev = {
            "schema_version": "1.0", "event_id": eid, "event_type": event_type,
            "event_time": (self.start + timedelta(seconds=t)).astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
            "source": "synthetic-generator", "run_id": self.run_id, "entity_id": entity_id,
            "vehicle_id": vehicle_id, "trip_id": trip_id, "delivery_id": delivery_id, "trace_id": f"T{self.n:04d}",
            "payload": payload,
        }
        self.items.append((t, ev))
        return ev


def receiver_for(delivery_id: str, deadline: str) -> dict:
    """Seeded receiver profile for the First-Attempt Guard: when the receiving desk closes, cash on delivery,
    whether a safe-drop is allowed, and whether the receiver acknowledged the slot. Derived from a hash of the
    delivery id so the scenario's random stream (and every canonical number) is untouched. Synthetic."""
    import hashlib
    from datetime import datetime as _dt, timedelta as _td
    h = int(hashlib.sha1(delivery_id.encode()).hexdigest()[:8], 16)
    dl = _dt.fromisoformat(deadline.replace("Z", "+00:00"))
    if delivery_id == "DL-17":  # canonical: the grocer's receiving dock closes at 10:50, slot not acknowledged
        return {"closes_at": (dl + _td(minutes=10)).isoformat(), "cod": False, "safe_drop_ok": True, "ack": "none",
                "note": "receiving dock closes 10 min after the promise"}
    return {"closes_at": (dl + _td(minutes=5 + (h % 4) * 10)).isoformat(), "cod": h % 5 == 0,
            "safe_drop_ok": h % 3 != 0, "ack": "confirmed" if h % 2 else "none"}


def _pos(vid: str, frac: float) -> tuple[float, float]:
    pts = ROUTES[vid]
    if len(pts) == 1:
        return pts[0]
    f = min(0.999, max(0.0, frac)) * (len(pts) - 1)
    i = int(f)
    a, b = pts[i], pts[i + 1]
    k = f - i
    return a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k


def build_s1(run_id: str = "R1", seed: int = 17, start: datetime | None = None, duration_s: int = 420,
             disruption: bool = True, monsoon: bool | None = None) -> list[tuple[float, dict]]:
    """Return a time-ordered event list. disruption=False produces the no-disruption baseline."""
    b = Builder(run_id, start or scenario_start(), seed)
    st = b.start
    dl = lambda m: (st + timedelta(minutes=m)).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")  # noqa: E731

    # t=0 baseline: plans, infrastructure, vehicle energy
    b.add(0, "delivery.plan", "DL-17", {"delivery_id": "DL-17", "trip_id": "TR-09", "vehicle_id": "EV-07", "deadline": dl(40),
                                        "remaining_km": 18, "service_min": 5, "status": "en_route", "receiver": receiver_for("DL-17", dl(40))},
          vehicle_id="EV-07", trip_id="TR-09", delivery_id="DL-17")
    b.add(0, "delivery.plan", "DL-19", {"delivery_id": "DL-19", "trip_id": "TR-11", "vehicle_id": "EV-03", "deadline": dl(75),
                                        "remaining_km": 22, "service_min": 6, "status": "en_route", "receiver": receiver_for("DL-19", dl(75))},
          vehicle_id="EV-03", trip_id="TR-11", delivery_id="DL-19")
    b.add(0, "delivery.plan", "DL-23", {"delivery_id": "DL-23", "trip_id": "TR-14", "vehicle_id": "EV-05", "deadline": dl(70),
                                        "remaining_km": 26, "service_min": 5, "status": "en_route", "receiver": receiver_for("DL-23", dl(70))},
          vehicle_id="EV-05", trip_id="TR-14", delivery_id="DL-23")
    for seg, base in (("SEG-12", 38), ("SEG-07", 45), ("SEG-21", 40)):
        b.add(0, "road.status", seg, {"segment_id": seg, "mean_speed_kph": base, "baseline_speed_kph": base,
                                      "distinct_vehicles": 6})
    for zid in ("Z-1", "Z-2"):
        b.add(0, "zone.status", zid, {"zone_id": zid, "capacity": 1, "occupied": 0, "held": 0, "expected_wait_min": 0,
                                      "max_vehicle_length_m": 6.0 if zid == "Z-1" else 5.0, "state_version": 1})
    soc = {"EV-07": 22.0, "EV-02": 70.0, "EV-03": 64.0, "EV-05": 58.0}
    for vid, s in soc.items():
        b.add(0, "vehicle.ev", vid, {"soc_pct": s, "usable_kwh": 50, "battery_temp_c": 31, "kwh_per_km": 0.35,
                                     "soh_pct": 96, "soh_source": "synthetic"}, vehicle_id=vid)
    b.add(0, "vehicle.health", "V-03", {"profile_id": "diesel-van-v1", "engine_temp_c": 92, "rpm": 1800,
                                        "vibration_rms_g": 0.55, "aux_voltage_v": 13.8, "fault_flags": []}, vehicle_id="V-03")
    for sid, occ, q, kw in (("STN-A", 4, 0, 350), ("STN-B", 2, 0, 150)):
        b.add(0, "charger.status", sid, {"station_id": sid, "connector_type": "CCS2", "total_ports": 4, "occupied_ports": occ,
                                         "queue_count": q, "effective_kw": kw, "status": "online"})

    # background telemetry every 5 s for moving vehicles; progress reduces remaining distance (never twice)
    remaining = {"EV-07": 18.0, "EV-03": 22.0, "EV-05": 26.0}
    driven = {"EV-07": 0.0, "EV-03": 0.0, "EV-05": 0.0}
    for t in range(5, duration_s + 1, 5):
        for vid in ("EV-07", "EV-03", "EV-05"):
            slow = disruption and vid == "EV-07" and t >= 60
            spd = (14 if slow else 36) + b.rnd.uniform(-3, 3)
            driven[vid] += spd * 5 / 3600
            lat, lon = position_at_km(vid, driven[vid])
            trip, dlv = TRIP_OF[vid]
            b.add(t, "vehicle.gps", vid, {"lat": round(lat, 6), "lon": round(lon, 6), "speed_kph": round(spd, 1),
                                          "segment_id": "SEG-12" if vid == "EV-07" else "SEG-21", "position_quality": "good"},
                  vehicle_id=vid, trip_id=trip, delivery_id=dlv)
            remaining[vid] = max(0.0, remaining[vid] - spd * 5 / 3600)
            if t % 30 == 0:
                b.add(t, "delivery.status", dlv, {"delivery_id": dlv, "trip_id": trip, "vehicle_id": vid,
                                                  "status": "en_route", "remaining_km": round(remaining[vid], 2)},
                      vehicle_id=vid, trip_id=trip, delivery_id=dlv)
        if t % 30 == 0:
            for vid, s in soc.items():
                drain = 0.0 if vid in ("EV-02",) else 0.05
                soc[vid] = round(s - drain, 2)
                temp = 31 + (t / 60) * 0.3
                if disruption and vid == "EV-07" and t >= 240:
                    temp = 47 + (t - 240) / 30  # 10:04 battery-temperature warning
                b.add(t, "vehicle.ev", vid, {"soc_pct": soc[vid], "usable_kwh": 50, "battery_temp_c": round(temp, 1),
                                             "kwh_per_km": 0.35, "soh_pct": 96, "soh_source": "synthetic"}, vehicle_id=vid)
            v3temp = 92 + (min(t, 300) / 300) * 18 if disruption else 92
            b.add(t, "vehicle.health", "V-03", {"profile_id": "diesel-van-v1", "engine_temp_c": round(v3temp, 1),
                                                "rpm": 2180, "vibration_rms_g": 0.82 if disruption and t >= 200 else 0.55,
                                                "aux_voltage_v": 13.8, "fault_flags": ["F101"] if disruption and t >= 260 else []},
                  vehicle_id="V-03")

    _city_fleet(b, duration_s, disruption, dl)
    _charging_sessions(b, duration_s)

    if disruption:
        # 10:01 road slowdown on SEG-12 (three distinct vehicles) + braking cluster
        for t in (60, 120, 180, 240, 300, 360):
            b.add(t, "road.status", "SEG-12", {"segment_id": "SEG-12", "mean_speed_kph": 14, "baseline_speed_kph": 38,
                                               "distinct_vehicles": 3 + (t // 120)})
        for t, sev in ((70, 0.62), (95, 0.55), (130, 0.7)):
            b.add(t, "driving.event", "EV-07", {"kind": "harsh_brake", "severity": sev, "segment_id": "SEG-12",
                                                "synthetic_limit_kph": 40}, vehicle_id="EV-07", trip_id="TR-09")
        # 10:02 bay Z-1 occupied, 12 min wait
        for t in (120, 180, 240, 300, 360):
            b.add(t, "zone.status", "Z-1", {"zone_id": "Z-1", "capacity": 1, "occupied": 1, "held": 0, "expected_wait_min": 12,
                                            "max_vehicle_length_m": 6.0, "state_version": 2 + t // 60})
            b.add(t, "zone.status", "Z-2", {"zone_id": "Z-2", "capacity": 1, "occupied": 1 if t < 150 else 0, "held": 0,
                                            "expected_wait_min": 3, "max_vehicle_length_m": 5.0, "state_version": 2 + t // 60})
        # 10:03 Station A busy with queue, Station B free
        for t in (180, 300):
            b.add(t, "charger.status", "STN-A", {"station_id": "STN-A", "connector_type": "CCS2", "total_ports": 4,
                                                 "occupied_ports": 4, "queue_count": 3, "effective_kw": 350, "status": "online"})
            b.add(t, "charger.status", "STN-B", {"station_id": "STN-B", "connector_type": "CCS2", "total_ports": 4,
                                                 "occupied_ports": 1, "queue_count": 0, "effective_kw": 150, "status": "online"})
        if monsoon is None or monsoon:
            _monsoon(b)
    else:
        for t in (120, 240, 360):
            for zid in ("Z-1", "Z-2"):
                b.add(t, "zone.status", zid, {"zone_id": zid, "capacity": 1, "occupied": 0, "held": 0, "expected_wait_min": 0,
                                              "max_vehicle_length_m": 6.0 if zid == "Z-1" else 5.0, "state_version": 2 + t // 60})
    b.items.sort(key=lambda x: x[0])
    return b.items


def _city_fleet(b: Builder, duration_s: int, disruption: bool, dl) -> None:
    """The scaled fleet around S1: 24 more deliveries on real roads, idle vans at hubs, bays, and varied incidents."""
    from fleetpulse_processor.fleet_scale import EXTRA_SEGMENTS, EXTRA_TRIPS, EXTRA_VEHICLES, EXTRA_ZONES
    rnd = random.Random(b.rnd.random())
    for tid, t in EXTRA_TRIPS.items():
        b.add(0, "delivery.plan", t["delivery_id"], {"delivery_id": t["delivery_id"], "trip_id": tid, "vehicle_id": t["vehicle_id"],
                                                     "deadline": dl(t["deadline_min"]), "remaining_km": t["remaining_km"],
                                                     "service_min": t["service_min"], "status": "en_route",
                                                     "receiver": receiver_for(t["delivery_id"], dl(t["deadline_min"]))},
              vehicle_id=t["vehicle_id"], trip_id=tid, delivery_id=t["delivery_id"])
    # a few approach roads jam (each confirmed by >=3 distinct probes), the rest flow
    jammed = set(rnd.sample(sorted(EXTRA_SEGMENTS), 5)) if disruption else set()
    for seg, ref in EXTRA_SEGMENTS.items():
        b.add(0, "road.status", seg, {"segment_id": seg, "mean_speed_kph": ref["baseline_speed_kph"],
                                      "baseline_speed_kph": ref["baseline_speed_kph"], "distinct_vehicles": rnd.randint(3, 9)})
        if seg in jammed:
            for t in range(rnd.choice((60, 90, 150)), duration_s, 60):
                b.add(t, "road.status", seg, {"segment_id": seg, "mean_speed_kph": round(ref["baseline_speed_kph"] * rnd.uniform(0.3, 0.55), 1),
                                              "baseline_speed_kph": ref["baseline_speed_kph"], "distinct_vehicles": rnd.randint(3, 7)})
    busy_bays = set(rnd.sample(sorted(EXTRA_ZONES), 6)) if disruption else set()
    for zid, z in EXTRA_ZONES.items():
        for t in (0, 120, 240, 360):
            occ = 1 if zid in busy_bays and t >= 120 else 0
            b.add(t, "zone.status", zid, {"zone_id": zid, "capacity": 1, "occupied": occ, "held": 0,
                                          "expected_wait_min": rnd.choice((6, 9, 14, 20)) if occ else 0,
                                          "max_vehicle_length_m": z["max_vehicle_length_m"], "state_version": 1 + t // 60})
    # energy and health for every scaled vehicle (a couple run hot / low on purpose)
    hot = set(rnd.sample([v for v, r in EXTRA_VEHICLES.items() if r["type"] == "ev"], 2)) if disruption else set()
    sick = set(rnd.sample([v for v, r in EXTRA_VEHICLES.items() if r["type"] != "ev"], 2)) if disruption else set()
    soc = {v: round(rnd.uniform(18, 96), 1) for v, r in EXTRA_VEHICLES.items() if r["type"] == "ev"}
    moving = {t["vehicle_id"]: (tid, t) for tid, t in EXTRA_TRIPS.items()}
    driven = {v: 0.0 for v in moving}
    remaining = {v: t["remaining_km"] for v, (_, t) in moving.items()}
    speed = {v: rnd.uniform(22, 38) for v in moving}
    for t in range(0, duration_s + 1, 10):
        for vid, (tid, trip) in moving.items():
            seg = next(iter(trip["route_segments"]))
            slow = seg in jammed and t >= 90
            spd = max(3.0, (speed[vid] * (0.4 if slow else 1.0)) + rnd.uniform(-4, 4)) if remaining[vid] > 0 else 0.0
            driven[vid] += spd * 10 / 3600
            remaining[vid] = max(0.0, remaining[vid] - spd * 10 / 3600 * 1.35)
            lat, lon = position_at_km(vid, driven[vid])
            if t:
                b.add(t, "vehicle.gps", vid, {"lat": round(lat, 6), "lon": round(lon, 6), "speed_kph": round(spd, 1),
                                              "segment_id": seg, "position_quality": "good"},
                      vehicle_id=vid, trip_id=tid, delivery_id=trip["delivery_id"])
            if t and t % 30 == 0:
                b.add(t, "delivery.status", trip["delivery_id"], {"delivery_id": trip["delivery_id"], "trip_id": tid, "vehicle_id": vid,
                                                                  "status": "en_route" if remaining[vid] > 0.05 else "completed",
                                                                  "remaining_km": round(remaining[vid], 2)},
                      vehicle_id=vid, trip_id=tid, delivery_id=trip["delivery_id"])
            if disruption and slow and t % 50 == 0 and rnd.random() < 0.35:
                if rnd.random() < 0.5:  # dashcam saw why: a labelled hazard 2 s before the brake (synthetic edge model)
                    b.add(t - 2, "vehicle.vision", vid, {"label": rnd.choice(("pedestrian_crossing", "cut_in", "vehicle_stopped_ahead")),
                                                         "confidence": round(rnd.uniform(0.7, 0.95), 2), "model": "dashcam-edge-v1 (synthetic)"},
                          vehicle_id=vid, trip_id=tid)
                b.add(t, "driving.event", vid, {"kind": rnd.choice(("harsh_brake", "harsh_brake", "overspeed", "harsh_accel")),
                                                "severity": round(rnd.uniform(0.35, 0.8), 2), "segment_id": seg, "synthetic_limit_kph": 40},
                      vehicle_id=vid, trip_id=tid)
        if t % 30 == 0:
            for vid, r in EXTRA_VEHICLES.items():
                if r["type"] == "ev":
                    if vid in moving:
                        soc[vid] = max(3.0, round(soc[vid] - rnd.uniform(0.15, 0.45), 2))
                    temp = 30 + rnd.uniform(-1, 2) + (t / 60) * 0.4 + ((t - 150) / 25 if vid in hot and t > 150 else 0)
                    b.add(t, "vehicle.ev", vid, {"soc_pct": soc[vid], "usable_kwh": r["usable_kwh"], "battery_temp_c": round(temp, 1),
                                                 "kwh_per_km": r["kwh_per_km"], "soh_pct": rnd.choice((88, 91, 94, 97)),
                                                 "soh_source": "synthetic"}, vehicle_id=vid)
                else:
                    et = 88 + rnd.uniform(-2, 3) + (min(t, 360) / 360 * 22 if vid in sick else 0)
                    b.add(t, "vehicle.health", vid, {"profile_id": "diesel-van-v1", "engine_temp_c": round(et, 1),
                                                     "rpm": rnd.randint(1500, 2400) if vid in moving else 800,
                                                     "vibration_rms_g": round(0.85 if vid in sick and t > 200 else rnd.uniform(0.3, 0.6), 2),
                                                     "aux_voltage_v": round(rnd.uniform(13.4, 14.1), 1),
                                                     "fault_flags": ["P0217"] if vid in sick and t > 280 else []}, vehicle_id=vid)


def _charging_sessions(b: Builder, duration_s: int) -> None:
    """Partner vans' real charging sessions at the fleet's stations: the evidence the Charger Truth Layer scores.
    Healthy by default (90–100 % of rated power); the Scenario Lab injects dead or derated sessions."""
    rnd = random.Random(b.rnd.random())
    rated = {"STN-A": 350.0, "STN-B": 150.0}
    vans = ["EV-21", "EV-22", "EV-23", "EV-24", "EV-25", "EV-26"]
    for t in range(20, duration_s, 45):
        for sid, kw in rated.items():
            if rnd.random() < 0.7:
                b.add(t + rnd.randint(0, 20), "charger.observed", sid,
                      {"station_id": sid, "vehicle_id": rnd.choice(vans), "outcome": "session_started", "kw_rated": kw,
                       "kw_delivered": round(kw * rnd.uniform(0.9, 1.0), 1), "wait_min": rnd.choice([0, 0, 2, 4, 7]),
                       "failed_reason": None})


def _monsoon(b: Builder) -> None:
    """Heavy rain from 10:02; partner-fleet probes crawl through the Kurla LBS low point, then it drains."""
    for t, mm in ((90, 8.0), (150, 34.0), (240, 52.0), (330, 18.0), (390, 4.0)):
        b.add(t, "weather.rain", "WARD-L", {"ward": "L (Kurla, synthetic)", "rain_mm_h": mm, "gauge": "SYN-RG-07"})
    hs = (19.0760, 72.8790)
    probes = ["PF-21", "PF-34", "PF-47", "PF-58"]
    for i, vid in enumerate(probes):
        for t in range(160 + i * 15, 340, 20):
            jit = b.rnd.uniform(-0.002, 0.002)
            b.add(t, "vehicle.gps", vid, {"lat": round(hs[0] + jit, 6), "lon": round(hs[1] - jit, 6),
                                          "speed_kph": round(b.rnd.uniform(3, 8), 1), "segment_id": "SEG-21",
                                          "position_quality": "good", "probe": "partner-fleet (anonymised)"},
                  vehicle_id=vid)
    for t, vid in ((385, "PF-21"), (395, "PF-34"), (405, "PF-47")):
        b.add(t, "vehicle.gps", vid, {"lat": hs[0], "lon": hs[1], "speed_kph": 28.0, "segment_id": "SEG-21",
                                      "position_quality": "good", "probe": "partner-fleet (anonymised)"}, vehicle_id=vid)


def malformed_samples(run_id: str = "R1") -> list[dict]:
    """Deliberately bad events to demonstrate dead-letter routing."""
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    base = {"schema_version": "1.0", "source": "synthetic-generator", "run_id": run_id, "event_time": now}
    return [
        {**base, "event_id": "BAD-1", "event_type": "vehicle.ev", "entity_id": "EV-07", "payload": {"soc_pct": 140, "usable_kwh": 50, "kwh_per_km": 0.35}},
        {**base, "event_id": "BAD-2", "event_type": "vehicle.gps", "entity_id": "EV-07", "payload": {"lat": 123, "lon": 77.6, "speed_kph": 20}},
        {**base, "event_id": "BAD-3", "event_type": "zone.status", "entity_id": "Z-1", "payload": {"capacity": 1, "occupied": 3}},
        {**base, "event_id": "BAD-4", "schema_version": "9.0", "event_type": "vehicle.gps", "entity_id": "EV-07", "payload": {}},
    ]


def wobble(x: float, amp: float) -> float:
    return x + math.sin(x) * amp
