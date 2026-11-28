"""The engine must reproduce the solution concept's canonical numbers for scenario S1."""
from datetime import datetime, timedelta

from fleetpulse_generator.scenario import IST, build_s1, malformed_samples
from fleetpulse_processor.engine import Processor
from fleetpulse_processor.risk import score

START = datetime(2026, 11, 28, 10, 0, tzinfo=IST)


def run(until_s: float, disruption=True):
    p = Processor()
    last = {}
    alerts = []
    for t, ev in build_s1(start=START, disruption=disruption):
        if t > until_s:
            break
        for topic, _key, out in p.handle(ev):
            if topic == "state.v1":
                last[out["trip_id"]] = out["payload"]
            elif topic == "alerts.v1":
                alerts.append(out)
    return p, last, alerts


def hhmm(iso):
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(IST).strftime("%H:%M")


def test_worked_risk_example():
    assert score({"D": 0.9, "H": 0.2, "E": 0.06, "C": 0.7, "L": 0.8, "S": 0.4}).R == 55.4


def test_baseline_at_1000():
    _, s, _ = run(0)
    tr = s["TR-09"]
    assert hhmm(tr["eta"]) == "10:30"
    assert tr["slack_min"] == 10.0
    assert tr["arrival_soc_pct"] == 9.4
    assert "LOW_RESERVE" in tr["reason_codes"]


def test_disruption_makes_dl17_late_and_recommends_ev02():
    _, s, alerts = run(300)
    tr = s["TR-09"]
    assert tr["lateness_min"] >= 11
    assert {"ROAD_DELAY", "BAY_WAIT", "LOW_RESERVE"} <= set(tr["reason_codes"])
    top = next(c for c in tr["candidates"] if c.get("rank") == 1)
    assert top["candidate_id"] == "reassign:EV-02"
    assert top["lateness_min"] <= 0  # handoff 5 + free-flow 25 + bay + service 5 keeps the promise
    v03 = next(c for c in tr["candidates"] if c["candidate_id"] == "reassign:V-03")
    assert not v03["feasible"] and "HEALTH_CLEAR" in v03["rejected_reasons"]
    wait = next(c for c in tr["candidates"] if c["candidate_id"] == "wait")
    assert not wait["feasible"] and "RESERVE" in wait["rejected_reasons"]
    assert any(a["event_type"] == "alert.opened" for a in alerts)


def test_duplicates_are_ignored():
    p = Processor()
    ev = build_s1(start=START)[0][1]
    assert p.handle(ev)
    assert p.handle(dict(ev)) == []
    assert p.counters["duplicates"] == 1


def test_malformed_go_to_dead_letter():
    p = Processor()
    outs = [o for ev in malformed_samples() for o in p.handle(ev)]
    assert len(outs) == 4 and all(t == "rejected.v1" for t, _, _ in outs)
    codes = {o["error_code"] for _, _, o in outs}
    assert {"OUT_OF_RANGE", "OVER_CAPACITY", "UNKNOWN_VERSION"} <= codes


def test_no_disruption_baseline_stays_quiet():
    _, s, alerts = run(400, disruption=False)
    assert not [a for a in alerts if a["trip_id"] != "TR-09"]
    assert s["TR-11"]["risk"]["band"] in ("routine", "monitor")


def test_accepting_reassignment_recovers_the_delivery():
    p, s, _ = run(300)
    tr = s["TR-09"]
    action = {"schema_version": "1.0", "event_id": "ACT-1", "event_type": "action.review", "source": "app",
              "run_id": "R1", "entity_id": "TR-09", "trip_id": "TR-09", "vehicle_id": "EV-07",
              "event_time": (START + timedelta(seconds=301)).isoformat(),
              "payload": {"request_id": "r1", "candidate_id": "reassign:EV-02", "action": "accept",
                          "expected_version": tr["state_version"], "actor_alias": "dispatcher-1"}}
    outs = p.handle(action)
    after = next(o for t, _, o in outs if t == "state.v1")["payload"]
    assert after["vehicle_id"] == "EV-02"
    assert after["lateness_min"] == 0 and after["risk"]["R"] < 35
    assert after["last_action"]["status"] == "applied"


def test_stale_action_is_refused_by_the_pipeline():
    p, s, _ = run(120)
    stale = {"schema_version": "1.0", "event_id": "ACT-2", "event_type": "action.review", "source": "app",
             "run_id": "R1", "entity_id": "TR-09", "trip_id": "TR-09", "event_time": (START + timedelta(seconds=121)).isoformat(),
             "payload": {"request_id": "r2", "candidate_id": "reassign:EV-02", "action": "accept", "expected_version": 1}}
    after = next(o for t, _, o in p.handle(stale) if t == "state.v1")["payload"]
    assert after["vehicle_id"] == "EV-07" and after["last_action"]["status"] == "conflict"


def test_counterfactual_shows_acting_beats_waiting():
    from backend.app.features.counterfactual import compare
    r = compare("TR-09", 17, 300.0)
    assert r["best"]["candidate"] == "reassign:EV-02"
    assert r["minutes_saved"] > 10
    assert r["baseline"]["candidate"] == "wait"


def test_fleet_crowd_senses_waterlogging_and_flags_routed_trip():
    p, s, alerts = run(300)
    opened = [a for a in alerts if a["event_type"] == "city.hazard_opened"]
    assert opened and opened[0]["entity_id"] == "HS-KURLA-LBS"
    assert opened[0]["payload"]["distinct_vehicles"] >= 3 and opened[0]["payload"]["rain_mm_h"] >= 20
    assert "WATERLOGGING_HAZARD" in s["TR-11"]["reason_codes"]
    assert any(c["candidate_id"] == "alt_route" and c["feasible"] for c in s["TR-11"]["candidates"])


def test_hazard_clears_when_traffic_flows_again():
    _, _, alerts = run(420)
    assert any(a["event_type"] == "city.hazard_cleared" for a in alerts)


def test_customer_reschedule_moves_the_promise():
    p, s, _ = run(300)
    assert s["TR-09"]["lateness_min"] > 0
    ev = {"schema_version": "1.0", "event_id": "CUST-1", "event_type": "customer.reschedule", "source": "tracking-page",
          "run_id": "R1", "entity_id": "DL-17", "event_time": (START + timedelta(seconds=301)).isoformat(),
          "payload": {"delivery_id": "DL-17", "new_deadline": (START + timedelta(minutes=75)).isoformat(), "option": "later_slot"}}
    after = next(o for t, _, o in p.handle(ev) if t == "state.v1")["payload"]
    assert after["lateness_min"] == 0 and after["customer_reschedule"]["option"] == "later_slot"
