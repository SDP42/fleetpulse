"""Change explanations, hash-chained ledger and the lab command parser."""
import tempfile

import backend.app  # noqa: F401
from backend.app.features.changes import explain
from backend.app.features.lab import build, parse


def _state(R, comps, eta, reasons, version, vehicle="EV-07"):
    return {"trip_id": "TR-09", "vehicle_id": vehicle, "state_version": version, "eta": eta, "reason_codes": reasons,
            "feature_as_of": eta, "trigger_event": "zone.status", "parent_event_ids": ["E1"], "candidates": [],
            "risk": {"R": R, "band": "monitor" if R < 60 else "high", "components": comps,
                     "weights": {"D": .35, "H": .2, "E": .15, "C": .1, "L": .1, "S": .1}}}


def test_change_explanation_attributes_points_to_components():
    a = _state(28, {"D": .3, "H": 0, "E": .1, "C": .6, "L": 0, "S": 0}, "2026-11-28T05:11:00Z", ["ROAD_DELAY"], 5)
    b = _state(50, {"D": .7, "H": 0, "E": .1, "C": .6, "L": .8, "S": 0}, "2026-11-28T05:23:00Z", ["ROAD_DELAY", "BAY_WAIT"], 6)
    c = explain(a, b)
    pts = {x["component"]: x["points"] for x in c["contributions"]}
    assert pts == {"D": 14.0, "L": 8.0}
    assert c["reasons_added"] == ["BAY_WAIT"] and c["eta_shift_min"] == 12.0
    assert "deadline pressure +14 pts" in c["sentence"] and "zone.status" in c["sentence"]


def test_insignificant_change_is_not_recorded():
    a = _state(50, {"D": .7}, "2026-11-28T05:23:00Z", ["LATE"], 6)
    assert explain(a, {**a, "state_version": 7}) is None


def test_ledger_detects_tampering(monkeypatch):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from backend.app import ledger, models
    from backend.app.db import Base
    eng = create_engine(f"sqlite:///{tempfile.mkdtemp()}/l.db")
    Base.metadata.create_all(eng)
    monkeypatch.setattr(ledger, "SessionLocal", sessionmaker(eng, expire_on_commit=False))
    for i in range(5):
        ledger.append("R", "test", str(i), {"i": i})
    assert ledger.verify() == {**ledger.verify(), "valid": True, "entries": 5}
    with ledger.SessionLocal() as s:
        e = s.get(models.LedgerEntry, 3)
        e.payload = {"i": 999}  # tamper
        s.commit()
    v = ledger.verify()
    assert v["valid"] is False and v["broken_at_seq"] == 3


def test_lab_commands_become_valid_input_events():
    from fleetpulse_processor.validate import validate
    for text in ["close SEG-12", "flooding near Sion", "bay Z-1 blocked 25 min", "station B offline", "EV-07 overheating", "rain 40"]:
        p = parse(text)
        for ev in build(p["kind"], p["target"], p["value"]):
            validate({**ev, "event_time": "2026-11-28T04:35:00Z", "run_id": "R"})
