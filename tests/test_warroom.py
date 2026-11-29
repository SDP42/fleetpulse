"""Agent War Room converges on a feasible option backed by the agents whose evidence it fixes."""
from backend.app.routers.warroom import debate

TRIP = {"trip_id": "TR-09", "delivery_id": "DL-17", "state_version": 7, "lateness_min": 14, "vehicle_type": "ev",
        "arrival_soc_pct": 9.4, "reserve_pct": 10, "risk": {"R": 66}, "reason_codes": ["LATE", "LOW_RESERVE", "BAY_WAIT", "SAFETY_PATTERN"],
        "parent_event_ids": ["E1", "E2"], "candidates": [
            {"candidate_id": "reassign:EV-02", "label": "Reassign to EV-02", "feasible": True, "eta": "x", "lateness_min": -2},
            {"candidate_id": "alt_bay:Z-2", "label": "Use bay Z-2", "feasible": True, "eta": "x", "lateness_min": 4},
            {"candidate_id": "wait", "label": "Continue and wait", "feasible": True, "eta": "x", "lateness_min": 14}]}


def test_five_agents_speak_and_the_handoff_wins():
    d = debate(TRIP)
    assert [t["agent"] for t in d["turns"]] == ["Dispatch", "Energy", "Yard", "Customer", "Insurer"]
    assert d["proposal"]["candidate_id"] == "reassign:EV-02" and d["proposal"]["supporters"] >= 3
    assert all(t["evidence"] == ["E1", "E2"] for t in d["turns"])
