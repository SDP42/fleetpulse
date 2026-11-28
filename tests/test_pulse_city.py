"""pulse-city rules: each one fires on its pattern, stays quiet otherwise, and keeps its hysteresis/dedupe."""
from datetime import datetime, timedelta, timezone

from pulse_city.engine import CityProcessor, exposure_factor, flood_score

T0 = datetime(2026, 11, 28, 4, 30, tzinfo=timezone.utc)  # 10:00 IST
_n = [0]


def ev(et, payload, t, vid=None):
    _n[0] += 1
    return {"schema_version": "1.0", "event_id": f"E{_n[0]}", "event_type": et, "event_time": t.isoformat(), "source": "test",
            "entity_id": vid or "X", "vehicle_id": vid, "run_id": "T", "payload": payload}


def types(outs):
    return [o["event_type"] for _t, _k, o in outs]


def test_flood_score_components():
    c = flood_score(40, {"day_min_m": -1.2, "day_max_m": 2.1, "next2h_max_m": 2.1}, 3, 3)
    assert c == {"rain": 1.0, "tide": 1.0, "probe": 1.0, "F": 1.0}
    assert flood_score(0, {"day_min_m": -1.2, "day_max_m": 2.1, "next2h_max_m": -1.2}, 0, 0)["F"] == 0.0
    assert flood_score(10, None, 1, 1)["probe"] == 0.0  # one probe is not a pattern


def test_flood_risk_opens_after_two_windows_before_water_and_clears_with_hysteresis():
    p = CityProcessor()
    tide = {"now_m": 1.6, "next2h_max_m": 2.1, "day_min_m": -1.2, "day_max_m": 2.1}
    outs = p.handle(ev("tide.observation", tide, T0)) + p.handle(ev("weather.rain", {"rain_mm_h": 40}, T0 + timedelta(seconds=61)))
    assert "flood.risk" not in types(outs)  # F = 0.45 + 0.35 + 0 = 0.8 once: needs two windows
    outs = p.handle(ev("weather.rain", {"rain_mm_h": 40}, T0 + timedelta(seconds=125)))
    assert types(outs).count("flood.risk") == 3  # every low-lying cell, no van has reached the water yet
    req = [o for _t, _k, o in outs if o["event_type"] == "partner.request"]
    assert req and all(r["payload"]["party"] == "city" and "vehicle_id" not in r["payload"] or r["payload"].get("vehicle_id") is None for r in req)
    t = T0 + timedelta(seconds=125)
    cleared = []
    for k in range(1, 5):
        cleared += p.handle(ev("weather.rain", {"rain_mm_h": 0}, t + timedelta(seconds=61 * k)))
    p.tide = {"now_m": -1.0, "next2h_max_m": -1.0, "day_min_m": -1.2, "day_max_m": 2.1}
    for k in range(5, 9):
        cleared += p.handle(ev("weather.rain", {"rain_mm_h": 0}, t + timedelta(seconds=61 * k)))
    assert types(cleared).count("flood.risk_cleared") == 3


def test_cargo_shield_teleport_and_insurer_request():
    p = CityProcessor()
    p.handle(ev("vehicle.gps", {"lat": 19.07, "lon": 72.88, "speed_kph": 30}, T0, "EV-07"))
    outs = p.handle(ev("vehicle.gps", {"lat": 19.12, "lon": 72.88, "speed_kph": 30}, T0 + timedelta(seconds=5), "EV-07"))
    sec = [o for _t, _k, o in outs if o["event_type"] == "security.alert"]
    assert sec and sec[0]["payload"]["code"] == "GPS_TELEPORT" and sec[0]["payload"]["requires_human_review"]
    assert any(o["payload"].get("party") == "insurer" for _t, _k, o in outs if o["event_type"] == "partner.request")
    again = p.handle(ev("vehicle.gps", {"lat": 19.07, "lon": 72.88, "speed_kph": 30}, T0 + timedelta(seconds=9), "EV-07"))
    assert "security.alert" not in types(again)  # deduped for 10 minutes


def test_normal_driving_is_quiet():
    p = CityProcessor()
    outs = []
    for k in range(30):  # 30 km/h, 5 s fixes ≈ 42 m apart
        outs += p.handle(ev("vehicle.gps", {"lat": 19.07 + k * 0.00038, "lon": 72.88, "speed_kph": 30}, T0 + timedelta(seconds=5 * k), "EV-02"))
    assert not [t for t in types(outs) if t.startswith(("security", "welfare"))]


def test_frozen_fix_and_stationary_drain():
    p = CityProcessor()
    outs = []
    for k in range(4):
        outs += p.handle(ev("vehicle.gps", {"lat": 19.05, "lon": 72.86, "speed_kph": 25}, T0 + timedelta(seconds=5 * k), "DV-15"))
    assert any(o["payload"].get("code") == "GPS_FROZEN" for _t, _k, o in outs if o["event_type"] == "security.alert")
    q = CityProcessor()
    for k in range(4):
        q.handle(ev("vehicle.gps", {"lat": 19.05, "lon": 72.86, "speed_kph": 0}, T0 + timedelta(seconds=30 * k), "EV-11"))
    q.handle(ev("vehicle.ev", {"soc_pct": 60}, T0 + timedelta(minutes=2), "EV-11"))
    outs = q.handle(ev("vehicle.ev", {"soc_pct": 55.5}, T0 + timedelta(minutes=4), "EV-11"))
    assert any(o["payload"].get("code") == "ENERGY_DRAIN_STATIONARY" for _t, _k, o in outs)


def test_night_stop_only_at_night():
    p = CityProcessor()
    night = datetime(2026, 11, 28, 17, 0, tzinfo=timezone.utc)  # 22:30 IST
    outs = []
    for k in range(0, 13):
        outs += p.handle(ev("vehicle.gps", {"lat": 19.0 + k * 1e-6, "lon": 72.9, "speed_kph": 0}, night + timedelta(minutes=k), "EV-05"))
    assert any(o["payload"].get("code") == "NIGHT_STOP" for _t, _k, o in outs if o["event_type"] == "security.alert")


def test_heat_advisory_needs_heat_and_time_outside():
    assert exposure_factor(30, 80) == 0 and exposure_factor(40, 80) == 1 and exposure_factor(25, 300) == 1
    p = CityProcessor()
    p.handle(ev("weather.observation", {"apparent_c": 40, "us_aqi": 90}, T0))
    outs = []
    for k in range(6):
        outs += p.handle(ev("vehicle.gps", {"lat": 19.0 + k * 1e-6, "lon": 72.9, "speed_kph": 0}, T0 + timedelta(minutes=k), "EV-09"))
    heat = [o for _t, _k, o in outs if o["event_type"] == "welfare.heat"]
    assert heat and "not a medical" in heat[0]["payload"]["advice"]


def test_duty_break_advisory():
    p = CityProcessor()
    outs = []
    for k in range(0, 160, 2):
        outs += p.handle(ev("vehicle.gps", {"lat": 19.0 + k * 0.006, "lon": 72.9, "speed_kph": 30}, T0 + timedelta(minutes=k), "DV-03"))
    assert "welfare.duty" in types(outs)


def test_metrics_event():
    p = CityProcessor()
    p.handle(ev("weather.rain", {"rain_mm_h": 5}, T0))
    _t, key, m = p.metrics_due()
    assert key == "pipeline" and m["payload"]["transform"] == "pulse-city" and m["payload"]["counters"]["processed"] == 1
