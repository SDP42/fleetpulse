"""Loading-bay booking with atomic holds (engineering spec p.20, screen 05 acceptance).

In one critical section: expire stale holds, check the bay's capacity against overlapping active holds on
half-open intervals [start, end), then record the hold. A repeated request_id returns its original outcome.
Two dispatchers asking for the same slot → exactly one hold; the other gets a conflict plus free alternatives.
"""
from __future__ import annotations

import threading
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select

from fleetpulse_processor.reference import VEHICLES, ZONES

from .. import ledger
from ..db import SessionLocal
from ..models import BayHold

_lock = threading.Lock()
HOLD_TTL = timedelta(minutes=10)


def _utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _overlaps(a0, a1, b0, b1) -> bool:
    return _utc(a0) < _utc(b1) and _utc(b0) < _utc(a1)


def _dict(h: BayHold) -> dict[str, Any]:
    return {"hold_id": h.id, "request_id": h.request_id, "zone_id": h.zone_id, "trip_id": h.trip_id,
            "start": _utc(h.start).isoformat(), "end": _utc(h.end).isoformat(), "status": h.status,
            "expires_at": _utc(h.expires_at).isoformat(), "actor": h.actor}


def _expire(s, now: datetime) -> None:
    for h in s.scalars(select(BayHold).where(BayHold.status == "held")):
        if _utc(h.expires_at) <= now:
            h.status = "expired"


def free_intervals(s, run_id: str, zone_id: str, around: datetime, minutes: int, horizon_h: int = 2) -> list[dict]:
    active = [h for h in s.scalars(select(BayHold).where(BayHold.run_id == run_id, BayHold.zone_id == zone_id,
                                                         BayHold.status.in_(("held", "converted"))))]
    out, t = [], around.replace(second=0, microsecond=0)
    while t < around + timedelta(hours=horizon_h) and len(out) < 3:
        e = t + timedelta(minutes=minutes)
        if sum(_overlaps(t, e, h.start, h.end) for h in active) < ZONES[zone_id]["capacity"]:
            out.append({"start": t.isoformat(), "end": e.isoformat()})
            t = e
        else:
            t += timedelta(minutes=5)
    return out


def request_hold(run_id: str, request_id: str, zone_id: str, start: datetime, minutes: int, trip_id: str | None,
                 vehicle_id: str | None, actor: str) -> tuple[int, dict[str, Any]]:
    if zone_id not in ZONES:
        return 404, {"reason": "UNKNOWN_BAY"}
    if vehicle_id and VEHICLES.get(vehicle_id, {}).get("length_m", 0) > ZONES[zone_id]["max_vehicle_length_m"]:
        return 422, {"reason": "VEHICLE_TOO_LONG", "max_length_m": ZONES[zone_id]["max_vehicle_length_m"]}
    if not 5 <= minutes <= ZONES[zone_id]["max_dwell_min"]:
        return 422, {"reason": "DWELL_OUT_OF_RANGE", "max_dwell_min": ZONES[zone_id]["max_dwell_min"]}
    start = _utc(start)
    end = start + timedelta(minutes=minutes)
    now = datetime.now(timezone.utc)
    with _lock, SessionLocal() as s:  # one critical section: expire → check → record
        prior = s.scalar(select(BayHold).where(BayHold.request_id == request_id))
        if prior:
            return 200, {**_dict(prior), "idempotent_replay": True}
        _expire(s, now)
        clash = [h for h in s.scalars(select(BayHold).where(BayHold.run_id == run_id, BayHold.zone_id == zone_id,
                                                            BayHold.status.in_(("held", "converted"))))
                 if _overlaps(start, end, h.start, h.end)]
        if len(clash) >= ZONES[zone_id]["capacity"]:
            s.commit()
            return 409, {"reason": "SLOT_TAKEN", "held_by": [c.trip_id for c in clash],
                         "alternatives": free_intervals(s, run_id, zone_id, start, minutes)}
        h = BayHold(run_id=run_id, request_id=request_id, zone_id=zone_id, trip_id=trip_id, start=start, end=end,
                    expires_at=now + HOLD_TTL, status="held", actor=actor)
        s.add(h)
        s.commit()
        out = _dict(h)
    ledger.append(run_id, "yard.hold", zone_id, {"hold_id": out["hold_id"], "trip_id": trip_id, "start": out["start"],
                                                 "end": out["end"]}, actor=actor)
    return 201, out


def transition(hold_id: int, to: str, actor: str) -> tuple[int, dict]:
    with _lock, SessionLocal() as s:
        h = s.get(BayHold, hold_id)
        if not h:
            return 404, {"reason": "NOT_FOUND"}
        if h.status != "held":
            return 409, {"reason": f"hold is {h.status}"}
        h.status = to
        s.commit()
        out = _dict(h)
    ledger.append(h.run_id, f"yard.{to}", h.zone_id, {"hold_id": hold_id}, actor=actor)
    return 200, out


def schedule(run_id: str) -> dict[str, Any]:
    with _lock, SessionLocal() as s:
        _expire(s, datetime.now(timezone.utc))
        s.commit()
        rows = s.scalars(select(BayHold).where(BayHold.run_id == run_id).order_by(BayHold.start)).all()
        return {z: {**ZONES[z], "holds": [_dict(h) for h in rows if h.zone_id == z]} for z in ZONES}
