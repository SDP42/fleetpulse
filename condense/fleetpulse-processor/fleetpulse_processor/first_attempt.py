"""First-Attempt Guard (stage E): will this delivery fail on the first attempt, and why?

A failed first attempt (receiver closed, nobody to sign, cash not ready) costs a second trip, a day's delay and
an unhappy customer. The score is an explainable review index (points per factor), not a probability.
Acting on it is the customer's choice via PulseChat (reschedule or safe-drop) before the van arrives.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any

FLAG_AT = 0.40


def assess(receiver: dict | None, eta: datetime, eta_hi: datetime, lateness_min: float,
           safe_drop: bool, rescheduled: bool) -> dict[str, Any]:
    if not receiver:
        return {"risk": None, "factors": [], "status": "unknown"}
    factors: list[dict[str, Any]] = []
    risk = 0.05
    closes = datetime.fromisoformat(str(receiver["closes_at"]).replace("Z", "+00:00"))
    if eta > closes:
        risk += 0.45
        factors.append({"code": "AFTER_RECEIVING_HOURS", "points": 45, "detail": f"ETA after the receiving desk closes"})
    elif eta_hi > closes:
        risk += 0.20
        factors.append({"code": "WINDOW_OVERLAPS_CLOSE", "points": 20, "detail": "late end of the ETA window passes closing time"})
    if lateness_min > 15 and receiver.get("ack") != "confirmed":
        risk += 0.20
        factors.append({"code": "LATE_AND_UNACKNOWLEDGED", "points": 20, "detail": f"{round(lateness_min)} min late, slot not acknowledged"})
    if receiver.get("cod") and not receiver.get("safe_drop_ok"):
        risk += 0.10
        factors.append({"code": "CASH_ON_DELIVERY", "points": 10, "detail": "cash on delivery, no safe-drop"})
    if safe_drop:
        return {"risk": 0.03, "factors": [{"code": "SAFE_DROP_AGREED", "points": -100, "detail": "customer chose safe-drop"}],
                "status": "resolved"}
    if rescheduled:
        return {"risk": 0.05, "factors": [{"code": "RESCHEDULED", "points": -100, "detail": "customer moved the slot"}],
                "status": "resolved"}
    risk = round(min(0.95, risk), 2)
    return {"risk": risk, "factors": factors, "status": "flagged" if risk >= FLAG_AT else "ok",
            "options": ["reschedule", "safe_drop"] if receiver.get("safe_drop_ok") else ["reschedule"]}
