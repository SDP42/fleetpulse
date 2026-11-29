"""Dashcam Vision: a harsh brake the camera explains (JUSTIFIED_BY_VISION) never counts against the driver."""
from datetime import datetime, timedelta

from fleetpulse_generator.scenario import IST
from fleetpulse_processor.engine import Processor

START = datetime(2026, 11, 28, 10, 0, tzinfo=IST)


def _ev(i, et, at_s, payload, vid="VAN-03"):
    return {"schema_version": "1.0", "event_id": f"V-{i}", "event_type": et, "source": "test", "entity_id": vid,
            "event_time": (START + timedelta(seconds=at_s)).isoformat(), "trace_id": "T", "vehicle_id": vid,
            "payload": {"vehicle_id": vid, **payload}}


def test_vision_justifies_brake_and_unexplained_brake_counts():
    p = Processor()
    p.handle(_ev(1, "vehicle.vision", 0, {"label": "pedestrian_crossing", "confidence": 0.9, "model": "t"}))
    p.handle(_ev(2, "driving.event", 2, {"kind": "harsh_brake", "severity": 0.8}))
    v = p.vehicles["VAN-03"]
    assert len(v["justified"]) == 1 and v["justified"][0][3] == "pedestrian_crossing"
    assert not v["driving"]
    p.handle(_ev(3, "driving.event", 60, {"kind": "harsh_brake", "severity": 0.8}))  # no camera context
    assert len(v["driving"]) == 1
