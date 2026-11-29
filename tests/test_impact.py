"""Impact Scorecard: chosen option vs the do-nothing option from the same trip version."""
from backend.app.features.impact import outcome_of, scorecard


TRIP = {"lateness_min": 14.0, "vehicle_type": "ev", "candidates": [
    {"candidate_id": "wait", "lateness_min": 14.0, "extra_km": 0},
    {"candidate_id": "reassign:EV-02", "lateness_min": -2.0, "extra_km": 1.0}]}


def test_outcome_counts_minutes_and_a_prevented_late_delivery():
    o = outcome_of(TRIP, "reassign:EV-02")
    assert o["late_minutes_avoided"] == 14.0 and o["late_delivery_avoided"] and o["kind"] == "reassign"


def test_scorecard_sums_ledger_records_and_first_attempts():
    entries = [{"kind": "dispatcher.action", "payload": {"outcome": outcome_of(TRIP, "reassign:EV-02")}}]
    s = scorecard(entries, [{"lateness_min": 0, "first_attempt": {"avoided": True}}])
    assert s["late_minutes_avoided"] == 14.0 and s["penalty_rs_avoided"] == 168
    assert s["late_deliveries_avoided"] == 1 and s["failed_first_attempts_avoided"] == 1
