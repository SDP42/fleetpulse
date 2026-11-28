"""Stage C reference data — versioned synthetic profiles used for enrichment.

Mirrors the canonical S1 scenario from the solution concept (Bengaluru-style synthetic city).
"""
from __future__ import annotations

CONFIG_VERSION = "ref-2026-11-28.1"

RESERVE_PCT = 10.0  # synthetic minimum arrival state of charge
PLAN_SPEED_KPH = 43.2  # 18 km in 25 min free-flow

VEHICLES: dict[str, dict] = {
    "EV-07": {"type": "ev", "model": "Ace EV (synthetic)", "usable_kwh": 50, "kwh_per_km": 0.35, "length_m": 4.1,
              "profile": "ev-van-v1", "home": [12.9352, 77.6245]},
    "EV-02": {"type": "ev", "model": "Ace EV (synthetic)", "usable_kwh": 50, "kwh_per_km": 0.35, "length_m": 4.1,
              "profile": "ev-van-v1", "home": [12.9279, 77.6271]},
    "EV-03": {"type": "ev", "model": "Ace EV (synthetic)", "usable_kwh": 50, "kwh_per_km": 0.33, "length_m": 4.1,
              "profile": "ev-van-v1", "home": [12.9716, 77.5946]},
    "EV-05": {"type": "ev", "model": "Ace EV (synthetic)", "usable_kwh": 50, "kwh_per_km": 0.34, "length_m": 4.1,
              "profile": "ev-van-v1", "home": [12.9569, 77.7011]},
    "V-03": {"type": "diesel", "model": "Diesel van 2.0 (synthetic)", "length_m": 5.3,
             "profile": "diesel-van-v1", "home": [12.9141, 77.6411]},
}

# Health thresholds per profile (demo assumptions, not certified limits)
PROFILES: dict[str, dict] = {
    "ev-van-v1": {"battery_temp_warn_c": 45, "battery_temp_crit_c": 55, "vibration_warn_g": 0.8},
    "diesel-van-v1": {"engine_temp_warn_c": 100, "engine_temp_crit_c": 115, "vibration_warn_g": 0.8},
}

SEGMENTS: dict[str, dict] = {
    "SEG-12": {"name": "Hosur Rd flyover (synthetic)", "length_km": 4.5, "baseline_speed_kph": 38},
    "SEG-07": {"name": "Outer Ring Rd (synthetic)", "length_km": 6.0, "baseline_speed_kph": 45},
    "SEG-21": {"name": "Inner Ring Rd (synthetic)", "length_km": 5.2, "baseline_speed_kph": 40},
}

ZONES: dict[str, dict] = {
    "Z-1": {"name": "Koramangala bay 1", "capacity": 1, "max_vehicle_length_m": 6.0, "max_dwell_min": 30},
    "Z-2": {"name": "Koramangala bay 2", "capacity": 1, "max_vehicle_length_m": 5.0, "max_dwell_min": 30},
}

STATIONS: dict[str, dict] = {
    "STN-A": {"name": "Station A", "connector": "CCS2", "detour_km": 2.0, "detour_min": 6, "lat": 12.9301, "lon": 77.6180},
    "STN-B": {"name": "Station B", "connector": "CCS2", "detour_km": 3.4, "detour_min": 8, "lat": 12.9402, "lon": 77.6302},
}

# Active trips (scenario S1). Deadlines are minutes after scenario start (10:00 IST).
TRIPS: dict[str, dict] = {
    "TR-09": {"delivery_id": "DL-17", "vehicle_id": "EV-07", "deadline_min": 40, "zone_id": "Z-1",
              "route_segments": {"SEG-12": 0.25}, "alt_route": {"extra_km": 3.2, "avoids": "SEG-12"},
              "customer": "Synthetic grocer, Koramangala", "load": "18 crates"},
    "TR-11": {"delivery_id": "DL-19", "vehicle_id": "EV-03", "deadline_min": 75, "zone_id": "Z-2",
              "route_segments": {"SEG-21": 0.3}, "alt_route": {"extra_km": 2.1, "avoids": "SEG-21"},
              "customer": "Synthetic pharmacy, MG Rd", "load": "6 totes"},
    "TR-14": {"delivery_id": "DL-23", "vehicle_id": "EV-05", "deadline_min": 70, "zone_id": "Z-2",
              "route_segments": {"SEG-07": 0.35}, "alt_route": {"extra_km": 4.0, "avoids": "SEG-07"},
              "customer": "Synthetic electronics, Whitefield", "load": "12 parcels"},
}

BACKUP_HANDOFF_MIN = 5
