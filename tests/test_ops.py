"""Smart charging, atomic bay holds and maintenance trends."""
import tempfile
import threading
from datetime import datetime, timedelta, timezone

import backend.app  # noqa: F401
from backend.app.features import charging
from backend.app.features.maintenance import _trend


def test_charging_avoids_evening_peak_and_saves_money():
    r = charging.plan({"EV-07": 21.5, "EV-05": 57.5, "EV-03": 63.5, "EV-02": 70.0})
    assert r["savings"]["rs"] > 0 and all(p["ready_for_shift"] for p in r["plans"])
    hours = {int(s["hour"][:2]) for p in r["plans"] for s in p["slots"]}
    assert not hours & set(range(18, 22))  # no charging in the 18–22 h peak


def test_concurrent_bay_requests_commit_exactly_one(monkeypatch):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from backend.app import ledger
    from backend.app.db import Base
    from backend.app.features import yard
    eng = create_engine(f"sqlite:///{tempfile.mkdtemp()}/y.db", connect_args={"check_same_thread": False})
    Base.metadata.create_all(eng)
    sm = sessionmaker(eng, expire_on_commit=False)
    monkeypatch.setattr(yard, "SessionLocal", sm)
    monkeypatch.setattr(ledger, "SessionLocal", sm)
    start = datetime.now(timezone.utc) + timedelta(minutes=30)
    out = []
    ts = [threading.Thread(target=lambda i=i: out.append(yard.request_hold("R", f"req-{i}", "Z-2", start, 20, f"TR-{i}", None, "d")))
          for i in range(5)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    codes = sorted(c for c, _ in out)
    assert codes == [201, 409, 409, 409, 409]
    assert all(b["alternatives"] for c, b in out if c == 409)
    assert yard.request_hold("R", "req-0", "Z-2", start, 20, "TR-0", None, "d")[0] in (200, 409)
    assert yard.request_hold("R", "x", "Z-2", start, 20, None, "V-03", "d") == (422, {"reason": "VEHICLE_TOO_LONG", "max_length_m": 5.0})


def test_trend_projects_minutes_to_threshold():
    t = _trend([0, 1, 2, 3, 4, 5], [92, 95, 98, 101, 104, 107], 100, 115)
    assert t["minutes_to_warning"] == 0.0 and t["minutes_to_critical"] == round(8 / 3, 1) and t["confidence"] in ("medium", "high")
