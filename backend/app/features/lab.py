"""Scenario Lab — inject disruptions into the live pipeline, by button or plain-English command.

Every injection becomes ordinary input events (same contracts as sensors), so it travels through
validation, correlation, risk, automation and the ledger exactly like real data.
"""
from __future__ import annotations

import re
import uuid
from typing import Any

from fleetpulse_processor.reference import HOTSPOTS, SEGMENTS, STATIONS, VEHICLES, ZONES

KINDS = {
    "road_closure": "Severe slowdown on a road segment (3+ probe vehicles)",
    "road_recover": "Road segment back to normal speed",
    "bay_blocked": "Loading bay occupied with a long wait",
    "bay_free": "Loading bay freed",
    "charger_offline": "Charging station goes offline",
    "charger_online": "Charging station back online",
    "crash": "Van crash: 6.5 g impact with airbag (Golden-Hour Crash Response)",
    "charger_dead": "Ghost charger: 3 vans' sessions fail while the station still says online (Charger Truth)",
    "charger_slow": "Derated charger: 3 sessions deliver ~40% of rated power (Charger Truth)",
    "flood": "Waterlogging at a hotspot (heavy rain + crawling probes)",
    "battery_overheat": "EV battery temperature spike",
    "gps_spoof": "GPS tracker jumps 5 km in 5 s (Cargo Shield)",
    "high_tide": "Spring high tide in the next two hours (flood risk)",
    "harsh_braking": "Cluster of harsh-braking events",
    "rain": "Set rainfall intensity (mm/h)",
}


def _ev(event_type: str, entity: str, payload: dict, **ids) -> dict[str, Any]:
    eid = f"LAB-{uuid.uuid4().hex[:8]}"
    return {"schema_version": "1.0", "event_id": eid, "event_type": event_type, "source": "scenario-lab",
            "entity_id": entity, "trace_id": eid, "payload": payload, **ids}


def _sessions(sid: str, ok: bool, ratio: float) -> list[dict[str, Any]]:
    rated = {"STN-A": 350.0, "STN-B": 150.0}.get(sid, 150.0)
    return [_ev("charger.observed", sid, {"station_id": sid, "vehicle_id": v, "outcome": "session_started" if ok else "failed",
                                         "kw_rated": rated, "kw_delivered": round(rated * ratio, 1) if ok else 0.0,
                                         "wait_min": 3, "failed_reason": None if ok else "no_power"}, vehicle_id=v)
            for v in ("EV-21", "EV-24", "EV-26")]


def build(kind: str, target: str | None = None, value: float | None = None) -> list[dict[str, Any]]:
    if kind == "crash":
        from ..simulator import sim
        vid = target if target in VEHICLES else "EV-03"
        g = (sim.processor.vehicles.get(vid, {}).get("gps") or {})
        lat, lon = g.get("lat", VEHICLES[vid]["home"][0]), g.get("lon", VEHICLES[vid]["home"][1])
        return [_ev("vehicle.impact", vid, {"g_peak": value or 6.5, "airbag": True, "lat": lat, "lon": lon,
                                           "speed_before_kph": g.get("speed_kph", 32)}, vehicle_id=vid)]
    if kind in ("charger_dead", "charger_slow"):
        sid = target if target in STATIONS else "STN-B"
        return _sessions(sid, ok=kind == "charger_slow", ratio=value if value is not None else 0.4)
    if kind in ("road_closure", "road_recover"):
        seg = target if target in SEGMENTS else "SEG-12"
        base = SEGMENTS[seg]["baseline_speed_kph"]
        mean = base * (value if value is not None else 0.2) if kind == "road_closure" else base
        return [_ev("road.status", seg, {"segment_id": seg, "mean_speed_kph": round(mean, 1), "baseline_speed_kph": base,
                                         "distinct_vehicles": 5})]
    if kind in ("bay_blocked", "bay_free"):
        z = target if target in ZONES else "Z-1"
        blocked = kind == "bay_blocked"
        return [_ev("zone.status", z, {"zone_id": z, "capacity": 1, "occupied": 1 if blocked else 0, "held": 0,
                                       "expected_wait_min": value or 20 if blocked else 0,
                                       "max_vehicle_length_m": ZONES[z]["max_vehicle_length_m"], "state_version": 999})]
    if kind in ("charger_offline", "charger_online"):
        st = target if target in STATIONS else "STN-B"
        return [_ev("charger.status", st, {"station_id": st, "connector_type": "CCS2", "total_ports": 4, "occupied_ports": 0,
                                           "queue_count": 0, "effective_kw": 150,
                                           "status": "offline" if kind == "charger_offline" else "online"})]
    if kind == "rain":
        return [_ev("weather.rain", "WARD-LAB", {"ward": "lab", "rain_mm_h": float(value if value is not None else 45)})]
    if kind == "flood":
        hid = target if target in HOTSPOTS else "HS-KURLA-LBS"
        h = HOTSPOTS[hid]
        evs = [_ev("weather.rain", "WARD-LAB", {"ward": "lab", "rain_mm_h": 55.0})]
        for i in range(4):
            vid = f"PF-L{i}"
            evs.append(_ev("vehicle.gps", vid, {"lat": h["lat"] + 0.0005 * i, "lon": h["lon"] - 0.0004 * i, "speed_kph": 4.0,
                                                "segment_id": "LAB", "probe": "partner-fleet (anonymised)"}, vehicle_id=vid))
        return evs
    if kind == "battery_overheat":
        vid = target if VEHICLES.get(target or "", {}).get("type") == "ev" else "EV-07"
        return [_ev("vehicle.ev", vid, {"soc_pct": 30.0, "usable_kwh": 50, "battery_temp_c": float(value or 58),
                                        "kwh_per_km": 0.35, "soh_pct": 95, "soh_source": "synthetic"}, vehicle_id=vid)]
    if kind == "harsh_braking":
        vid = target if target in VEHICLES else "EV-07"
        return [_ev("driving.event", vid, {"kind": "harsh_brake", "severity": 0.7, "segment_id": "SEG-12"}, vehicle_id=vid)
                for _ in range(3)]
    if kind == "gps_spoof":  # Cargo Shield demo: the tracker jumps 5 km in 5 s
        vid = target if target in VEHICLES else "EV-07"
        h = VEHICLES[vid]["home"]
        return [_ev("vehicle.gps", vid, {"lat": h[0], "lon": h[1], "speed_kph": 28.0}, vehicle_id=vid),
                _ev("vehicle.gps", vid, {"lat": h[0] + 0.045, "lon": h[1], "speed_kph": 28.0}, vehicle_id=vid)]
    if kind == "high_tide":  # a spring high tide in the next two hours (pulse-city flood risk demo)
        top = float(value or 2.2)
        return [_ev("tide.observation", "MUMBAI-COAST", {"now_m": top - 0.4, "next2h_max_m": top, "day_min_m": -1.2, "day_max_m": top,
                                                         "observed_local": "lab", "attribution": "Scenario Lab (synthetic)"})]
    raise ValueError(f"unknown kind {kind}")


PATTERNS = [
    (r"\b(flood\w*|waterlog\w*|underpass\w*)", "flood"),
    (r"\b(reopen|recover|clear(ed)?|normal)\b.*\b(seg|road)", "road_recover"),
    (r"\b(close|closure|jam|block\w*|accident)\b.*\b(seg|road|highway)|\bseg-?\d+\b.*\b(close|jam|block)", "road_closure"),
    (r"\b(free|open|empty)\b.*\b(bay|zone|z-?\d)", "bay_free"),
    (r"\b(bay|zone|z-?\d)\b.*\b(block|full|busy|occupied)|\b(block|full|busy|occupied)\b.*\b(bay|zone|z-?\d)", "bay_blocked"),
    (r"\b(charger|station|stn)\b.*\b(down|offline|broken|fail)", "charger_offline"),
    (r"\b(charger|station|stn)\b.*\b(up|online|back)", "charger_online"),
    (r"\b(overheat\w*|hot|battery temp\w*|thermal)\b", "battery_overheat"),
    (r"\b(harsh|brak\w*|swerv\w*)\b", "harsh_braking"),
    (r"\brain\w*\b", "rain"),
]


def parse(text: str) -> dict[str, Any]:
    """Tiny deterministic command parser: 'flood at Kurla', 'close SEG-12', 'bay Z-1 blocked 25 min'."""
    t = text.lower()
    kind = next((k for pat, k in PATTERNS if re.search(pat, t)), None)
    if not kind:
        raise ValueError("Could not understand. Try: 'close SEG-12', 'flood at Kurla', 'bay Z-1 blocked', "
                         "'station B offline', 'EV-07 overheating', 'rain 40'.")
    target = None
    if m := re.search(r"\bseg-?(\d+)", t):
        target = f"SEG-{int(m.group(1)):02d}"
    elif m := re.search(r"\bz-?(\d)\b|\bzone\s*(\d)|\bbay\s*(\d)", t):
        target = f"Z-{next(g for g in m.groups() if g)}"
    elif m := re.search(r"\b(?:station|stn)[\s-]*([ab])\b", t):
        target = f"STN-{m.group(1).upper()}"
    elif m := re.search(r"\b(ev|v)-?(\d+)\b", t):
        target = f"{m.group(1).upper()}-{int(m.group(2)):02d}"
    elif kind == "flood":
        words = lambda name: [w.strip("(),") for w in name.lower().split() if len(w.strip("(),")) > 3 and w not in ("(synthetic)", "point,", "circle")]  # noqa: E731
        target = next((hid for hid, h in HOTSPOTS.items() if any(w in t for w in words(h["name"]))), None)
    value = float(m.group(1)) if (m := re.search(r"(\d+(?:\.\d+)?)\s*(mm|min|°|c\b|%)", t)) else None
    if kind == "road_closure" and value is not None:
        value = None  # minutes are not a speed ratio
    if kind == "rain" and value is None and (m := re.search(r"rain\w*\s+(\d+)", t)):
        value = float(m.group(1))
    return {"kind": kind, "target": target, "value": value, "description": KINDS[kind]}
