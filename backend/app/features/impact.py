"""Impact Scorecard: what the decisions in this run actually changed, measured on the simulator.

Every approved option is compared with the do-nothing option ("Continue and wait") that the same trip state offered at
decision time. The difference is written into the hash-chained ledger with the decision, so the totals here are a
replayable sum of audited records, not a dashboard guess. Money and carbon use labelled illustrative factors.
"""
from __future__ import annotations

from typing import Any

PENALTY_RS_PER_LATE_MIN = 12.0   # illustrative SLA penalty (same as the QuickKart sandbox clone)
KG_CO2_PER_KM = {"ev": 0.08, "diesel": 0.27, "cng": 0.2}  # illustrative grid / tailpipe factors per van-km


def outcome_of(trip: dict[str, Any], candidate_id: str | None) -> dict[str, Any] | None:
    """Chosen option vs the do-nothing baseline from the same trip version."""
    cands = trip.get("candidates") or []
    chosen = next((c for c in cands if c.get("candidate_id") == candidate_id), None)
    base = next((c for c in cands if c.get("candidate_id") == "wait"), None)
    if not chosen:
        return None
    base_late = (base or {}).get("lateness_min", trip.get("lateness_min", 0)) or 0
    late = chosen.get("lateness_min", 0) or 0
    late_saved = max(0.0, max(0.0, base_late) - max(0.0, late))
    return {"baseline_late_min": round(base_late, 1), "chosen_late_min": round(late, 1),
            "late_minutes_avoided": round(late_saved, 1),
            "late_delivery_avoided": base_late > 0 and late <= 0,
            "extra_km": chosen.get("extra_km", 0) or 0, "vehicle_type": trip.get("vehicle_type", "ev"),
            "kind": (candidate_id or "").split(":", 1)[0]}


def scorecard(entries: list[dict[str, Any]], trips: list[dict[str, Any]]) -> dict[str, Any]:
    outs = [e["payload"]["outcome"] for e in entries
            if e["kind"] in ("dispatcher.action", "automation.approved") and (e["payload"] or {}).get("outcome")]
    # First-Attempt Guard (stage E in the transform): a trip whose failure risk peaked high and is now resolved
    fa = [t for t in trips if (t.get("first_attempt") or {}).get("avoided")]
    mins = sum(o["late_minutes_avoided"] for o in outs)
    km = sum(o["extra_km"] for o in outs)
    co2 = sum(o["extra_km"] * KG_CO2_PER_KM.get(o["vehicle_type"], 0.2) for o in outs)
    by_kind: dict[str, int] = {}
    for o in outs:
        by_kind[o["kind"]] = by_kind.get(o["kind"], 0) + 1
    late_now = [t for t in trips if t.get("lateness_min", 0) > 0]
    return {"decisions": len(outs), "late_minutes_avoided": round(mins, 1),
            "late_deliveries_avoided": sum(1 for o in outs if o["late_delivery_avoided"]),
            "penalty_rs_avoided": round(mins * PENALTY_RS_PER_LATE_MIN),
            "extra_km": round(km, 1), "extra_kgco2e": round(co2, 2),
            "failed_first_attempts_avoided": len(fa), "by_decision": by_kind,
            "still_late": len(late_now), "trips": len(trips),
            "assumptions": f"Measured on the simulator: each approved option vs 'continue and wait' from the same trip version; "
                           f"₹{PENALTY_RS_PER_LATE_MIN:.0f}/late minute and per-km CO₂ factors are illustrative."}
