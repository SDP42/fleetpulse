"""Stage C reference data — versioned synthetic profiles used for enrichment.

Mirrors the canonical S1 scenario from the solution concept (Mumbai-anchored synthetic city).
"""
from __future__ import annotations

CONFIG_VERSION = "ref-2026-11-28.1"

RESERVE_PCT = 10.0  # synthetic minimum arrival state of charge
PLAN_SPEED_KPH = 43.2  # 18 km in 25 min free-flow

VEHICLES: dict[str, dict] = {
    "EV-07": {"type": "ev", "model": "Ace EV (synthetic)", "usable_kwh": 50, "kwh_per_km": 0.35, "length_m": 4.1,
              "profile": "ev-van-v1", "home": [19.1176, 72.9060]},
    "EV-02": {"type": "ev", "model": "Ace EV (synthetic)", "usable_kwh": 50, "kwh_per_km": 0.35, "length_m": 4.1,
              "profile": "ev-van-v1", "home": [19.0420, 72.8640]},
    "EV-03": {"type": "ev", "model": "Ace EV (synthetic)", "usable_kwh": 50, "kwh_per_km": 0.33, "length_m": 4.1,
              "profile": "ev-van-v1", "home": [19.1136, 72.8697]},
    "EV-05": {"type": "ev", "model": "Ace EV (synthetic)", "usable_kwh": 50, "kwh_per_km": 0.34, "length_m": 4.1,
              "profile": "ev-van-v1", "home": [19.0771, 72.9986]},
    "V-03": {"type": "diesel", "model": "Diesel van 2.0 (synthetic)", "length_m": 5.3,
             "profile": "diesel-van-v1", "home": [19.0176, 72.8562]},
}

# Health thresholds per profile (demo assumptions, not certified limits)
PROFILES: dict[str, dict] = {
    "ev-van-v1": {"battery_temp_warn_c": 45, "battery_temp_crit_c": 55, "vibration_warn_g": 0.8},
    "diesel-van-v1": {"engine_temp_warn_c": 100, "engine_temp_crit_c": 115, "vibration_warn_g": 0.8},
}

SEGMENTS: dict[str, dict] = {
    "SEG-12": {"name": "Western Express Hwy link (synthetic)", "length_km": 4.5, "baseline_speed_kph": 38},
    "SEG-07": {"name": "Sion–Panvel Hwy (synthetic)", "length_km": 6.0, "baseline_speed_kph": 45},
    "SEG-21": {"name": "LBS Marg (synthetic)", "length_km": 5.2, "baseline_speed_kph": 40},
}

ZONES: dict[str, dict] = {
    "Z-1": {"name": "BKC bay 1", "capacity": 1, "max_vehicle_length_m": 6.0, "max_dwell_min": 30},
    "Z-2": {"name": "BKC bay 2", "capacity": 1, "max_vehicle_length_m": 5.0, "max_dwell_min": 30},
}

STATIONS: dict[str, dict] = {
    "STN-A": {"name": "Station A", "connector": "CCS2", "detour_km": 2.0, "detour_min": 6, "lat": 19.0650, "lon": 72.8700},
    "STN-B": {"name": "Station B", "connector": "CCS2", "detour_km": 3.4, "detour_min": 8, "lat": 19.0700, "lon": 72.8790},
}

# Active trips (scenario S1). Deadlines are minutes after scenario start (10:00 IST).
TRIPS: dict[str, dict] = {
    "TR-09": {"delivery_id": "DL-17", "vehicle_id": "EV-07", "deadline_min": 40, "zone_id": "Z-1",
              "route_segments": {"SEG-12": 0.25}, "alt_route": {"extra_km": 3.2, "avoids": "SEG-12"},
              "customer": "Synthetic grocer, Bandra Kurla Complex", "load": "18 crates"},
    "TR-11": {"delivery_id": "DL-19", "vehicle_id": "EV-03", "deadline_min": 75, "zone_id": "Z-2",
              "route_segments": {"SEG-21": 0.3}, "alt_route": {"extra_km": 2.1, "avoids": "SEG-21"},
              "customer": "Synthetic pharmacy, Ghatkopar", "load": "6 totes"},
    "TR-14": {"delivery_id": "DL-23", "vehicle_id": "EV-05", "deadline_min": 70, "zone_id": "Z-2",
              "route_segments": {"SEG-07": 0.35}, "alt_route": {"extra_km": 4.0, "avoids": "SEG-07"},
              "customer": "Synthetic electronics, Vashi", "load": "12 parcels"},
}

BACKUP_HANDOFF_MIN = 5

# Synthetic monsoon waterlogging hotspots (illustrative locations, radius in metres).
HOTSPOTS: dict[str, dict] = {
    "HS-KURLA-LBS": {"name": "LBS Marg low point, Kurla (synthetic)", "lat": 19.0760, "lon": 72.8790, "radius_m": 700,
                     "baseline_speed_kph": 35},
    "HS-SION-CIRCLE": {"name": "Sion circle underpass (synthetic)", "lat": 19.0436, "lon": 72.8642, "radius_m": 600,
                       "baseline_speed_kph": 30},
    "HS-MILAN-SUBWAY": {"name": "Milan subway (synthetic)", "lat": 19.0896, "lon": 72.8410, "radius_m": 500,
                        "baseline_speed_kph": 30},
}
# Which hotspots lie on each trip's planned route
TRIP_HOTSPOTS: dict[str, list[str]] = {"TR-11": ["HS-KURLA-LBS"], "TR-09": [], "TR-14": ["HS-SION-CIRCLE"]}
HAZARD_MIN_VEHICLES = 3
HAZARD_SPEED_RATIO = 0.3


# ---------------------------------------------------------------- scaled city fleet (deterministic, synthetic)
from .fleet_scale import EXTRA_SEGMENTS, EXTRA_TRIPS, EXTRA_VEHICLES, EXTRA_ZONES, HUBS  # noqa: E402

for _v in ("EV-07", "EV-02", "EV-03", "EV-05", "V-03"):
    VEHICLES[_v]["hub"] = "H-BKC"  # the canonical S1 vans share the BKC/Sion depot
for _z in ("Z-1", "Z-2"):
    ZONES[_z] |= {"hub": "H-BKC", "lat": 19.0660, "lon": 72.8680}
VEHICLES.update(EXTRA_VEHICLES)
TRIPS.update(EXTRA_TRIPS)
ZONES.update(EXTRA_ZONES)
SEGMENTS.update(EXTRA_SEGMENTS)
for _t in EXTRA_TRIPS:
    TRIP_HOTSPOTS.setdefault(_t, [])
