"""Golden-Hour Crash Response (pulse-city): impact → incident, nearest trauma hospital, corridor, yield advisories, FNOL."""
from datetime import datetime, timedelta, timezone

from pulse_city.engine import CityProcessor

T0 = datetime(2026, 11, 28, 4, 30, tzinfo=timezone.utc)
_n = [0]


def ev(et, payload, t, vid=None):
    _n[0] += 1
    return {"schema_version": "1.0", "event_id": f"G{_n[0]}", "event_type": et, "event_time": t.isoformat(), "source": "test",
            "entity_id": vid or "X", "vehicle_id": vid, "run_id": "T", "payload": payload}


def outs_of(cp, e):
    return [o for _t, _k, o in cp.handle(e)]


def test_crash_raises_incident_routes_to_hospital_and_clears_corridor():
    cp = CityProcessor()
    # crashed van near Kurla, another van right on the way from the hospital, a third far away in Borivali
    outs_of(cp, ev("vehicle.gps", {"lat": 19.0726, "lon": 72.8826, "speed_kph": 30}, T0, "EV-03"))
    outs_of(cp, ev("vehicle.gps", {"lat": 19.0700, "lon": 72.8815, "speed_kph": 25}, T0, "EV-21"))
    outs_of(cp, ev("vehicle.gps", {"lat": 19.2307, "lon": 72.8567, "speed_kph": 25}, T0, "DV-15"))
    outs = outs_of(cp, ev("vehicle.impact", {"g_peak": 6.5, "airbag": True}, T0 + timedelta(seconds=5), "EV-03"))
    kinds = [o["event_type"] for o in outs]
    inc = next(o["payload"] for o in outs if o["event_type"] == "emergency.incident")
    assert inc["severity"] == "critical" and inc["hospital"]["id"] == "BHABHA_K"
    assert inc["golden_hour"]["within_golden_hour"] and len(inc["corridor"]) > 2
    yields = [o["payload"]["vehicle_id"] for o in outs if o["event_type"] == "emergency.yield"]
    assert yields == ["EV-21"]
    parties = [o["payload"]["party"] for o in outs if o["event_type"] == "partner.request"]
    assert parties == ["ambulance", "insurer"]
    assert kinds.count("emergency.incident") == 1


def test_minor_bump_is_not_a_crash_and_repeat_is_suppressed():
    cp = CityProcessor()
    outs_of(cp, ev("vehicle.gps", {"lat": 19.07, "lon": 72.88, "speed_kph": 20}, T0, "EV-05"))
    assert not [o for o in outs_of(cp, ev("vehicle.impact", {"g_peak": 1.8}, T0, "EV-05")) if o["event_type"].startswith("emergency")]
    first = outs_of(cp, ev("vehicle.impact", {"g_peak": 8.0}, T0 + timedelta(seconds=1), "EV-05"))
    again = outs_of(cp, ev("vehicle.impact", {"g_peak": 8.0}, T0 + timedelta(seconds=30), "EV-05"))
    assert any(o["event_type"] == "emergency.incident" for o in first)
    assert not any(o["event_type"] == "emergency.incident" for o in again)
