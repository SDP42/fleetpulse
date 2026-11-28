"""First-Attempt Guard: explainable risk, flagged for DL-17 (dock closes 10:50), resolved by the customer's choice."""
from datetime import datetime, timedelta

from fleetpulse_generator.scenario import IST, build_s1
from fleetpulse_processor.engine import Processor
from fleetpulse_processor.first_attempt import assess

START = datetime(2026, 11, 28, 10, 0, tzinfo=IST)


def test_assess_factors_and_resolution():
    rec = {"closes_at": (START + timedelta(minutes=50)).isoformat(), "cod": True, "safe_drop_ok": False, "ack": "none"}
    late = assess(rec, START + timedelta(minutes=55), START + timedelta(minutes=58), 20, False, False)
    assert late["status"] == "flagged" and {f["code"] for f in late["factors"]} == {"AFTER_RECEIVING_HOURS", "LATE_AND_UNACKNOWLEDGED", "CASH_ON_DELIVERY"}
    assert late["options"] == ["reschedule"]  # no safe-drop allowed for this receiver
    fine = assess(rec, START + timedelta(minutes=30), START + timedelta(minutes=33), 0, False, False)
    assert fine["status"] == "ok"
    assert assess(None, START, START, 0, False, False)["status"] == "unknown"


def _run(p, until):
    last = {}
    for t, ev in build_s1(start=START):
        if t > until:
            break
        for tp, _k, o in p.handle(ev):
            if tp == "state.v1":
                last[o["payload"]["delivery_id"]] = o["payload"]
    return last


def test_dl17_flagged_then_avoided_by_safe_drop():
    p = Processor()
    last = _run(p, 420)
    fa = last["DL-17"]["first_attempt"]
    assert fa["status"] == "flagged" and "FIRST_ATTEMPT_RISK" in last["DL-17"]["reason_codes"]
    tid = next(k for k, t in p.trips.items() if t["delivery_id"] == "DL-17")
    outs = p.handle({"schema_version": "1.0", "event_id": "FA-SD", "event_type": "partner.chat.safe_drop", "source": "test",
                     "event_time": (START + timedelta(minutes=7, seconds=5)).isoformat(), "entity_id": "DL-17",
                     "payload": {"delivery_id": "DL-17"}})
    st = next(o["payload"] for tp, _k, o in outs if tp == "state.v1" and o["trip_id"] == tid)
    assert st["first_attempt"]["status"] == "resolved" and st["first_attempt"]["avoided"]
    assert "FIRST_ATTEMPT_RISK" not in st["reason_codes"]
