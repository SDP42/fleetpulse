"""Counterfactual replay — "what if the dispatcher had acted at 10:02 instead of 10:06?"

The processor is deterministic and the generator is seeded, so we can replay identical inputs under a
different decision in a sandbox and compare modeled outcomes. Results are projections, not measurements.
"""
from __future__ import annotations

from datetime import timedelta
from functools import lru_cache
from typing import Any

from fleetpulse_generator.scenario import build_s1, scenario_start
from fleetpulse_processor.engine import Processor


def _replay(seed: int, decision_at_s: float | None, candidate: str | None, trip_id: str, horizon_s: int = 420) -> dict:
    start = scenario_start()
    events = build_s1(f"CF-{seed}", seed=seed, start=start)
    p = Processor()
    last: dict[str, Any] | None = None
    decided = decision_at_s is None
    risk_trace: list[tuple[float, float]] = []
    applied_at = None
    for t, ev in events:
        if t > horizon_s:
            break
        if not decided and t > decision_at_s and last:
            cand = next((c for c in last["candidates"] if c["candidate_id"] == candidate), None)
            if not cand or not cand["feasible"]:
                return {"error": f"{candidate} not feasible at t={decision_at_s:.0f}s",
                        "available": [c["candidate_id"] for c in last["candidates"] if c["feasible"]]}
            act = {"schema_version": "1.0", "event_id": f"CF-ACT-{decision_at_s}", "event_type": "action.review",
                   "source": "counterfactual", "run_id": f"CF-{seed}", "entity_id": trip_id, "trip_id": trip_id,
                   "event_time": (start + timedelta(seconds=decision_at_s)).isoformat(),
                   "payload": {"request_id": "cf", "candidate_id": candidate, "action": "accept",
                               "expected_version": last["state_version"], "actor_alias": "counterfactual"}}
            for topic, _, out in p.handle(act):
                if topic == "state.v1" and out["trip_id"] == trip_id:
                    last = out["payload"]
            decided, applied_at = True, decision_at_s
        for topic, _, out in p.handle(ev):
            if topic == "state.v1" and out["trip_id"] == trip_id:
                last = out["payload"]
                risk_trace.append((t, last["risk"]["R"]))
    if not last:
        return {"error": "trip produced no state"}
    # thin the trace for charts
    step = max(1, len(risk_trace) // 60)
    return {
        "candidate": candidate or "wait", "decision_at_s": applied_at,
        "decision_clock": None if applied_at is None else (start + timedelta(seconds=applied_at)).strftime("%H:%M:%S"),
        "vehicle_id": last["vehicle_id"], "eta": last["eta"], "lateness_min": last["lateness_min"],
        "slack_min": last["slack_min"], "arrival_soc_pct": last["arrival_soc_pct"], "final_R": last["risk"]["R"],
        "band": last["risk"]["band"], "remaining_km": last["remaining_km"], "reason_codes": last["reason_codes"],
        "risk_trace": [{"t": t, "R": r} for t, r in risk_trace[::step]],
    }


@lru_cache(maxsize=64)
def compare(trip_id: str = "TR-09", seed: int = 17, decision_at_s: float = 300.0) -> dict:
    """Wait-only baseline vs every feasible option at the given decision time, plus decision-timing sweep."""
    baseline = _replay(seed, None, None, trip_id)
    probe = _replay(seed, decision_at_s, "__probe__", trip_id)
    options = probe.get("available", [])
    runs = [baseline] + [r for r in (_replay(seed, decision_at_s, c, trip_id) for c in options) if "error" not in r]
    best = min(runs[1:], key=lambda r: (r["lateness_min"], r["remaining_km"]), default=None)
    timing = []
    if best:
        for t in (90, 150, 210, 270, 330, 390):
            r = _replay(seed, t, best["candidate"], trip_id)
            timing.append({"decision_at_s": t, "clock": r.get("decision_clock"), "lateness_min": r.get("lateness_min"),
                           "feasible": "error" not in r, "note": r.get("error")})
    saved = None if not best else round(baseline["lateness_min"] - best["lateness_min"], 1)
    return {"trip_id": trip_id, "seed": seed, "decision_at_s": decision_at_s, "baseline": baseline, "options": runs[1:],
            "best": best, "minutes_saved": saved, "decision_timing": timing,
            "disclaimer": "Modeled replay of identical synthetic inputs; projections, not measured delivery outcomes."}
