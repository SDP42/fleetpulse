"""Charger Truth Layer (P1-4): stations are judged by the fleet's own sessions, not by their status feed."""
from datetime import datetime, timedelta

from fleetpulse_generator.scenario import IST, build_s1
from fleetpulse_processor.engine import Processor

START = datetime(2026, 11, 28, 10, 0, tzinfo=IST)


def _run(until_s: float):
    p, last = Processor(), {}
    for t, ev in build_s1(start=START):
        if t > until_s:
            break
        for topic, _k, out in p.handle(ev):
            if topic == "state.v1" and out.get("trip_id"):
                last[out["trip_id"]] = out["payload"]
    return p, last


def _obs(p: Processor, sid: str, n: int, outcome: str, at_s: float, ratio: float = 1.0):
    outs = []
    for i in range(n):
        t = (START + timedelta(seconds=at_s + i)).astimezone().isoformat()
        ev = {"schema_version": "1.0", "event_id": f"OBS-{sid}-{outcome}-{at_s}-{i}", "event_type": "charger.observed",
              "event_time": t, "source": "test", "entity_id": sid, "trace_id": "T", "vehicle_id": "EV-21",
              "payload": {"station_id": sid, "vehicle_id": "EV-21", "outcome": outcome, "kw_rated": 150.0,
                          "kw_delivered": 150.0 * ratio if outcome == "session_started" else 0.0, "wait_min": 4,
                          "failed_reason": None if outcome == "session_started" else "no_power"}}
        outs += p.handle(ev)
    return outs


def _charge(state: dict, sid: str) -> dict:
    return next(c for c in state["candidates"] if c["candidate_id"] == f"charge:{sid}")


def test_ghost_charger_flips_in_three_observations_and_dl17_moves_station():
    p, last = _run(300)
    before = _charge(last["TR-09"], "STN-B")
    assert before["feasible"], "STN-B is the free station in S1 and should be offered before any evidence"
    outs = _obs(p, "STN-B", 3, "failed", 301)
    flips = [o for tp, _k, o in outs if o.get("event_type") == "charger.truth"]
    assert flips and flips[-1]["payload"]["flip"] == "ghost"
    trip = [o["payload"] for tp, _k, o in outs if tp == "state.v1" and o.get("trip_id") == "TR-09"][-1]
    b = _charge(trip, "STN-B")
    assert not b["feasible"]
    assert any(c["code"] == "CHARGER_TRUSTED" and not c["ok"] for c in b["constraint_checks"])
    best = next(c for c in trip["candidates"] if c["candidate_id"].startswith("charge:") and c["feasible"])
    assert best["candidate_id"] == "charge:STN-A"


def test_derated_charger_is_planned_at_delivered_power():
    p, last = _run(300)
    base = _charge(last["TR-09"], "STN-B")["lateness_min"]
    outs = _obs(p, "STN-B", 3, "session_started", 301, ratio=0.4)
    trip = [o["payload"] for tp, _k, o in outs if tp == "state.v1" and o.get("trip_id") == "TR-09"][-1]
    slow = _charge(trip, "STN-B")
    assert p.truth.assess("STN-B")["derated"]
    assert slow["lateness_min"] > base
    assert any(c["code"] == "CHARGER_TRUSTED" and "derated" in c["detail"] for c in slow["constraint_checks"])


def test_bad_outcome_is_rejected():
    p = Processor()
    outs = p.handle({"schema_version": "1.0", "event_id": "BAD-OBS", "event_type": "charger.observed",
                     "event_time": START.isoformat(), "source": "test", "entity_id": "STN-A",
                     "payload": {"station_id": "STN-A", "outcome": "maybe"}})
    assert any(tp == "rejected.v1" for tp, _k, _o in outs)
