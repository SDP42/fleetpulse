"""Partner fan-out (stage F) and partner replies (stages B/E) run inside the transform."""
from datetime import datetime, timedelta

from fleetpulse_generator.scenario import IST, build_s1
from fleetpulse_processor.engine import Processor

START = datetime(2026, 11, 28, 10, 0, tzinfo=IST)


def run(p, until_s):
    outs = []
    for t, ev in build_s1(start=START):
        if t > until_s:
            break
        outs += p.handle(ev)
    return outs


def reply(event_type, payload, n=[0]):
    n[0] += 1
    return {"schema_version": "1.0", "event_id": f"PR-{n[0]}", "event_type": event_type, "source": "sandbox-clone",
            "event_time": (START + timedelta(minutes=6)).isoformat(), "entity_id": "x", "run_id": None, "payload": payload}


def requests(outs, party=None):
    return [o for tp, _k, o in outs if tp == "workflow.v1" and o["event_type"] == "partner.request"
            and (party is None or o["payload"]["party"] == party)]


def test_dl17_fans_out_to_partners_once():
    p = Processor()
    outs = run(p, 400)
    parties = {r["payload"]["party"] for r in requests(outs)}
    assert {"shipper", "chat"} <= parties  # DL-17 runs late → SLA clock + proactive customer message
    full = requests(run(Processor(), 10_000))
    cpo = [r for r in full if r["payload"]["party"] == "cpo"]
    assert any(r["payload"]["delivery_id"] == "DL-17" for r in cpo)  # EV-07 arrives at 9.7 % vs 10 % reserve
    keys = [(r["payload"]["party"], r["payload"].get("delivery_id"), r["payload"].get("verb"),
             r["payload"].get("lateness_min") if r["payload"].get("verb") == "proactive_delay" else r["payload"].get("first_attempt_risk"))
            for r in requests(outs, "chat")]
    assert len(keys) == len(set(keys))  # deduplicated per lateness step


def test_unknown_partner_reply_is_rejected_and_missing_field_too():
    p = Processor()
    bad = p.handle(reply("partner.cpo.teleport", {"x": 1}))
    assert bad[0][0] == "rejected.v1" and bad[0][2]["error_code"] == "UNKNOWN_TYPE"
    bad = p.handle(reply("partner.cpo.slot_confirmed", {"station_id": "STN-A"}))
    assert bad[0][2]["error_code"] == "MISSING_FIELD"


def test_cpo_slot_confirmation_removes_queue_wait_and_rejection_blocks_option():
    p = Processor()
    run(p, 300)
    tid = next(k for k, t in p.trips.items() if t["delivery_id"] == "DL-17")
    outs = p.handle(reply("partner.cpo.slot_confirmed", {"station_id": "STN-A", "trip_id": tid, "reservation_id": "VG-1"}))
    st = next(o for tp, _k, o in outs if tp == "state.v1" and o["trip_id"] == tid)["payload"]
    c = next(c for c in st["candidates"] if c["candidate_id"] == "charge:STN-A")
    assert any(ch["code"] == "CPO_SLOT" and ch["ok"] for ch in c["constraint_checks"]) and "slot confirmed" in c["label"]
    assert st["partner_refs"][-1]["type"] == "partner.cpo.slot_confirmed"
    outs = p.handle(reply("partner.cpo.slot_rejected", {"station_id": "STN-A", "trip_id": tid, "reason": "all ports down"}))
    st = next(o for tp, _k, o in outs if tp == "state.v1" and o["trip_id"] == tid)["payload"]
    c = next(c for c in st["candidates"] if c["candidate_id"] == "charge:STN-A")
    assert not c["feasible"] and "CPO_SLOT" in c["rejected_reasons"]


def test_dealer_booking_makes_backup_unavailable():
    p = Processor()
    run(p, 300)
    tid = next(k for k, t in p.trips.items() if t["delivery_id"] == "DL-17")
    p.handle(reply("partner.dealer.slot_booked", {"vehicle_id": "EV-02", "booking_id": "SB-1"}))
    outs = p.handle(reply("partner.shipper.penalty_waived", {"delivery_id": "DL-17"}))
    st = next(o for tp, _k, o in outs if tp == "state.v1" and o["trip_id"] == tid)["payload"]
    c = next((c for c in st["candidates"] if c["candidate_id"] == "reassign:EV-02"), None)
    assert c is None or (not c["feasible"] and "AVAILABLE" in c["rejected_reasons"])


def test_safe_drop_shortens_service_and_eta():
    p = Processor()
    run(p, 300)
    tid = next(k for k, t in p.trips.items() if t["delivery_id"] == "DL-17")
    before = p.handle(reply("partner.chat.keep", {"delivery_id": "DL-17"}))
    eta0 = next(o for tp, _k, o in before if tp == "state.v1" and o["trip_id"] == tid)["payload"]["eta"]
    after = p.handle(reply("partner.chat.safe_drop", {"delivery_id": "DL-17"}))
    st = next(o for tp, _k, o in after if tp == "state.v1" and o["trip_id"] == tid)["payload"]
    assert st["eta"] < eta0 and st["breakdown_min"]["service"] <= 2.0
