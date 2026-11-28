"""Case thread: one shared, ordered story per delivery that every persona reads.

The same decision is visible everywhere it matters — the dispatcher approves a reassignment, the driver app shows the
handoff, the customer page shows the new window, the supervisor sees it closed. Sources are the stream's own outputs
(explained state changes from state.v1), dispatcher actions, automation transitions (workflow.v1) and the tamper-evident
ledger (customer choices, driver reports, supervisor commands, broadcasts).
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from .. import ledger
from ..db import SessionLocal
from ..models import Action, AutomationRun, Projection, TripChange
from ..simulator import sim

router = APIRouter(prefix="/api/cases")

STAGES = ["assigned", "en_route", "risk_detected", "decision", "driver_notified", "customer_informed", "delivered"]
ACTOR = {"customer": "customer", "driver": "driver", "supervisor-1": "supervisor", "dispatcher-1": "dispatcher",
         "system": "stream", "automation": "automation"}


def _iso(x: Any) -> str:
    return x.isoformat() if isinstance(x, datetime) else str(x)


def _to_sim(wall: datetime | str) -> str:
    """Wall-clock app events are placed on the simulation clock so one thread reads in order."""
    w = datetime.fromisoformat(_iso(wall).replace("Z", "+00:00"))
    if w.tzinfo is None:
        w = w.replace(tzinfo=timezone.utc)
    now_sim = datetime.fromisoformat(sim.status()["clock_utc"].replace("Z", "+00:00"))
    speed = max(1.0, float(sim.status().get("speed") or 1))
    return (now_sim - timedelta(seconds=(datetime.now(timezone.utc) - w).total_seconds() * speed)).isoformat()


def thread(trip_id: str) -> dict[str, Any]:
    with SessionLocal() as s:
        proj = s.scalar(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip",
                                                 Projection.entity_id == trip_id))
        if not proj:
            raise LookupError(f"no trip {trip_id} in run {sim.run_id}")
        t = proj.payload
        changes = s.scalars(select(TripChange).where(TripChange.run_id == sim.run_id, TripChange.trip_id == trip_id)
                            .order_by(TripChange.id)).all()
        actions = s.scalars(select(Action).where(Action.run_id == sim.run_id, Action.trip_id == trip_id)).all()
        autos = [a for a in s.scalars(select(AutomationRun).where(AutomationRun.run_id == sim.run_id)).all()
                 if (a.payload or {}).get("trip_id") == trip_id]
    refs = {trip_id, t["delivery_id"], t["vehicle_id"]}
    led = [e for e in ledger.entries(sim.run_id, 400)
           if e["ref"] in refs or any(r in e["ref"] for r in (trip_id, t["delivery_id"])) or e["kind"] == "command.broadcast"]

    ev: list[dict[str, Any]] = []
    for c in changes:
        ev.append({"at": c.at, "actor": "stream", "kind": "state", "title": c.sentence, "seen_by": ["dispatcher", "supervisor"],
                   "topic": "state.v1"})
    for a in actions:
        ev.append({"at": _to_sim(a.created_at), "actor": "dispatcher", "kind": "decision",
                   "title": f"Dispatcher {a.action_type}ed {a.candidate_id or ''}".strip(), "detail": a.note,
                   "status": a.status, "seen_by": ["driver", "customer", "supervisor"], "topic": "raw.ops.v1"})
    for a in autos:
        ev.append({"at": _to_sim(a.created_at), "actor": "automation", "kind": "automation", "title": a.summary,
                   "status": a.status, "detail": f"{a.tier.replace('_', ' ')}{' · decided by ' + a.decided_by if a.decided_by else ''}",
                   "seen_by": ["supervisor", "dispatcher"] + (["customer"] if "message" in a.rule else []) +
                              (["driver"] if a.rule in ("reassign_vehicle", "charger_soft_hold", "bay_soft_hold") else []),
                   "topic": "workflow.v1"})
    for e in led:
        kind = e["kind"]
        title = {"customer.choice": f"Customer chose: {e['payload'].get('option')}",
                 "driver.report": f"Driver reported {e['payload'].get('kind', '').replace('_', ' ')}",
                 "command.broadcast": f"Advisory to {e['payload'].get('audience')}: {e['payload'].get('message', '')[:90]}",
                 }.get(kind, f"{kind.replace('.', ' ')} · {e['ref']}")
        if kind.startswith("automation."):
            continue  # already represented by the automation row
        ev.append({"at": _to_sim(e["at"]), "actor": ACTOR.get(e["actor"], e["actor"]), "kind": kind.split(".")[0], "title": title,
                   "seen_by": ["dispatcher", "supervisor", "driver"] if kind == "command.broadcast" else ["dispatcher", "supervisor"],
                   "topic": "workflow.v1", "hash": e["hash"][:10]})
    ev.sort(key=lambda x: x["at"])

    choice = t.get("choice") or {}
    decided = bool(actions) or any(a.status in ("approved", "executed", "undo_window") and a.rule == "reassign_vehicle" for a in autos) \
        or (choice.get("kind") not in (None, "wait"))
    reached = {
        "assigned": True,
        "en_route": t["status"] in ("en_route", "at_stop", "delivered"),
        "risk_detected": bool(t.get("reason_codes")) or t["risk"]["R"] >= 35,
        "decision": decided,
        "driver_notified": decided,
        "customer_informed": any("message" in a.rule for a in autos) or any(e["kind"] == "customer.choice" for e in led),
        "delivered": t["status"] == "delivered",
    }
    return {"trip_id": trip_id, "delivery_id": t["delivery_id"], "vehicle_id": t["vehicle_id"], "customer": t.get("customer"),
            "status": t["status"], "eta": t["eta"], "deadline": t["deadline"], "lateness_min": t["lateness_min"],
            "risk": t["risk"], "choice": choice, "stages": [{"id": s_, "done": reached[s_]} for s_ in STAGES],
            "events": ev, "clock_utc": sim.status()["clock_utc"]}


@router.get("/{trip_id}")
def case(trip_id: str):
    try:
        return thread(trip_id)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None


@router.get("")
def cases():
    with SessionLocal() as s:
        ids = [p.entity_id for p in s.scalars(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip"))]
    return [thread(i) for i in ids]
