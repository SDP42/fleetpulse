"""Stage D · Charger Truth Layer.

Station status feeds say "online"; the fleet's own charging sessions say whether a port actually charges. Every
`charger.observed` event (a van's real session outcome) updates a rolling 24 h record per station:

* reliability_score  0–100 = share of successful sessions, weighted by delivered / rated power
* ghost              last 3 observations all failed while the station still reports online → exclude it
* derated            median delivered/rated < 0.6 over the last 3 successful sessions → plan with the real kW

Stage E reads `assess(sid)`: ghost stations get CHARGER_UNRELIABLE and are not offered; derated stations are planned
at their delivered power, so the charging option honestly costs more minutes.
"""
from __future__ import annotations

from collections import deque
from datetime import datetime, timedelta
from statistics import median
from typing import Any

WINDOW = timedelta(hours=24)
GHOST_AFTER = 3          # consecutive failed sessions
DERATE_RATIO = 0.6       # delivered / rated below this = derated
DERATE_SAMPLES = 3


class ChargerTruth:
    def __init__(self) -> None:
        self.obs: dict[str, deque] = {}

    def observe(self, p: dict[str, Any], now: datetime) -> tuple[dict, dict]:
        """Record one session outcome; return (before, after) assessments so callers can react to flips."""
        sid = p["station_id"]
        before = self.assess(sid)
        q = self.obs.setdefault(sid, deque())
        ok = p.get("outcome") == "session_started"
        rated = float(p.get("kw_rated") or 0) or None
        delivered = float(p.get("kw_delivered") or 0) if ok else 0.0
        q.append({"at": now, "ok": ok, "ratio": (delivered / rated) if (ok and rated) else (0.0 if not ok else 1.0),
                  "kw_delivered": delivered, "kw_rated": rated, "wait_min": p.get("wait_min"),
                  "reason": p.get("failed_reason"), "vehicle_id": p.get("vehicle_id")})
        while q and now - q[0]["at"] > WINDOW:
            q.popleft()
        return before, self.assess(sid)

    def assess(self, sid: str) -> dict[str, Any]:
        q = list(self.obs.get(sid, ()))
        if not q:
            return {"reliability_score": None, "ghost": False, "derated": False, "observations": 0, "delivered_ratio": None}
        score = round(100 * sum(o["ratio"] if o["ok"] else 0.0 for o in q) / len(q))
        last = q[-GHOST_AFTER:]
        ghost = len(last) >= GHOST_AFTER and not any(o["ok"] for o in last)
        oks = [o["ratio"] for o in q if o["ok"]][-DERATE_SAMPLES:]
        ratio = round(median(oks), 2) if oks else None
        derated = len(oks) >= DERATE_SAMPLES and ratio is not None and ratio < DERATE_RATIO
        reasons = [o["reason"] for o in q if not o["ok"] and o["reason"]]
        return {"reliability_score": min(100, score), "ghost": ghost, "derated": derated, "observations": len(q),
                "delivered_ratio": ratio, "failures": len([o for o in q if not o["ok"]]),
                "last_failure_reason": reasons[-1] if reasons else None,
                "median_wait_min": median([o["wait_min"] for o in q if o["wait_min"] is not None]) if any(o["wait_min"] is not None for o in q) else None}
