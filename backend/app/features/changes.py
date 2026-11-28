"""'Why did it change?' — explain each meaningful change in a trip's state.

Compares consecutive trip states and attributes the risk delta to its components (in points of R:
Δcomponent × weight × 100), lists reason codes that appeared or cleared, ETA and vehicle changes, and
names the triggering input event. Deterministic text, no LLM needed, so every change is auditable.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

NAMES = {"D": "deadline pressure", "H": "vehicle health", "E": "energy deficit", "C": "congestion",
         "L": "loading-bay wait", "S": "safety pattern"}
IST = timezone(timedelta(hours=5, minutes=30))


def _hm(iso: str) -> str:
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(IST).strftime("%H:%M")


def explain(prev: dict[str, Any] | None, cur: dict[str, Any]) -> dict[str, Any] | None:
    if prev is None:
        return None
    r0, r1 = prev["risk"]["R"], cur["risk"]["R"]
    contrib = []
    for k, w in cur["risk"]["weights"].items():
        a = prev["risk"]["components"].get(k) or 0.0
        b = cur["risk"]["components"].get(k) or 0.0
        pts = round((b - a) * w * 100, 1)
        if abs(pts) >= 0.5:
            contrib.append({"component": k, "name": NAMES[k], "points": pts, "from": round(a, 2), "to": round(b, 2)})
    contrib.sort(key=lambda c: -abs(c["points"]))
    added = sorted(set(cur["reason_codes"]) - set(prev["reason_codes"]))
    cleared = sorted(set(prev["reason_codes"]) - set(cur["reason_codes"]))
    eta_shift = round((datetime.fromisoformat(cur["eta"].replace("Z", "+00:00"))
                       - datetime.fromisoformat(prev["eta"].replace("Z", "+00:00"))).total_seconds() / 60, 1)
    vehicle = None if prev["vehicle_id"] == cur["vehicle_id"] else [prev["vehicle_id"], cur["vehicle_id"]]
    band = None if prev["risk"]["band"] == cur["risk"]["band"] else [prev["risk"]["band"], cur["risk"]["band"]]
    top0 = next((c["candidate_id"] for c in prev.get("candidates", []) if c.get("rank") == 1), None)
    top1 = next((c["candidate_id"] for c in cur.get("candidates", []) if c.get("rank") == 1), None)
    meaningful = abs(r1 - r0) >= 2 or added or cleared or abs(eta_shift) >= 1 or vehicle or band or top0 != top1
    if not meaningful:
        return None
    parts = [f"R {r0:.0f} → {r1:.0f} ({r1 - r0:+.0f})"]
    if contrib:
        parts.append("driven by " + ", ".join(f"{c['name']} {c['points']:+.0f} pts" for c in contrib[:3]))
    if abs(eta_shift) >= 1:
        parts.append(f"ETA {_hm(prev['eta'])} → {_hm(cur['eta'])} ({eta_shift:+.0f} min)")
    if added:
        parts.append("new: " + ", ".join(added))
    if cleared:
        parts.append("cleared: " + ", ".join(cleared))
    if vehicle:
        parts.append(f"vehicle {vehicle[0]} → {vehicle[1]}")
    if top0 != top1 and top1:
        parts.append(f"best option now {top1}")
    trigger = cur.get("trigger_event")
    return {"trip_id": cur["trip_id"], "from_version": prev["state_version"], "to_version": cur["state_version"],
            "at": cur["feature_as_of"], "trigger_event_type": trigger,
            "trigger_event_id": (cur.get("parent_event_ids") or [None])[-1],
            "risk_from": r0, "risk_to": r1, "band_change": band, "contributions": contrib,
            "reasons_added": added, "reasons_cleared": cleared, "eta_shift_min": eta_shift,
            "vehicle_change": vehicle, "best_option": [top0, top1] if top0 != top1 else None,
            "sentence": "; ".join(parts) + (f". Triggered by {trigger}." if trigger else ".")}
