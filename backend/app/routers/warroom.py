"""Agent War Room: five role agents argue one at-risk delivery from live evidence, then converge on one proposal.

Each agent is a transparent rule over the trip's own state (reason codes, candidates, constraint checks, energy,
bay waits, first-attempt risk). Every turn cites evidence IDs and is published as `agent.turn` on workflow.v1, so the
debate is auditable and replayable. The proposal still needs a human: Approve goes through the normal action loop.
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from ..db import SessionLocal
from ..kafka_bridge import emit
from ..models import Projection
from ..simulator import sim

router = APIRouter(prefix="/api/warroom")


def _trip(trip_id: str) -> dict:
    with SessionLocal() as s:
        p = s.scalar(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip", Projection.entity_id == trip_id))
    if not p:
        raise HTTPException(404, f"no trip {trip_id}")
    return p.payload


def debate(t: dict) -> dict:
    feas = [c for c in t.get("candidates", []) if c.get("feasible")]
    by = {c["candidate_id"].split(":", 1)[0]: c for c in feas}
    ev = (t.get("parent_event_ids") or [])[-3:]
    late, codes = t.get("lateness_min", 0), set(t.get("reason_codes", []))
    fa = t.get("first_attempt") or {}
    turns = []

    def say(agent, stance, text, pick=None):
        turns.append({"agent": agent, "stance": stance, "text": text, "prefers": pick, "evidence": ev})

    top = feas[0] if feas else None
    say("Dispatch", "lead", f"{t['delivery_id']} is {'+' + str(round(late)) + ' min late' if late > 0 else 'on time'} (risk {t['risk']['R']:.0f}). "
        f"Best feasible option: {top['label'] if top else 'none'}.", top and top["candidate_id"])
    if t.get("vehicle_type") == "ev":
        arr = t.get("arrival_soc_pct")
        ch = by.get("charge")
        say("Energy", "warn" if "LOW_RESERVE" in codes else "ok",
            f"Arrival battery {arr}% vs reserve {t.get('reserve_pct', 10)}%. " +
            (f"Charging stop needed; {ch['label']} keeps the van legal." if "LOW_RESERVE" in codes and ch else
             "A handoff to a charged van also solves the reserve." if "LOW_RESERVE" in codes else "No energy objection."),
            (ch or by.get("reassign") or {}).get("candidate_id") if "LOW_RESERVE" in codes else None)
    else:
        say("Energy", "ok", "Diesel/CNG van: no reserve constraint.")
    bay = by.get("alt_bay")
    say("Yard", "warn" if "BAY_WAIT" in codes else "ok",
        f"Bay wait is part of the delay. {bay['label']} is free." if "BAY_WAIT" in codes and bay else "Bays are not the bottleneck.",
        bay and "BAY_WAIT" in codes and bay["candidate_id"])
    say("Customer", "warn" if late > 0 or (fa.get("risk") or 0) >= 0.5 else "ok",
        ("Customer will likely be out; offer safe-drop or a reschedule before arrival. " if (fa.get("risk") or 0) >= 0.5 else "") +
        (f"Tell them now: {round(late)} min late, honest window." if late > 0 else "Promise holds."))
    risky = [c for c in feas if c["candidate_id"].startswith("alt_route") and "WATERLOGGING_HAZARD" in codes]
    say("Insurer", "warn" if ("SAFETY_PATTERN" in codes or "WATERLOGGING_HAZARD" in codes) else "ok",
        "Avoid the flooded segment and harsh-braking stretch; a handoff lowers claim exposure." if ("SAFETY_PATTERN" in codes or "WATERLOGGING_HAZARD" in codes)
        else "No claim exposure on these options.", (by.get("reassign") or {}).get("candidate_id") if risky or "SAFETY_PATTERN" in codes else None)
    votes: dict[str, int] = {}
    for tr in turns:
        if tr["prefers"]:
            votes[tr["prefers"]] = votes.get(tr["prefers"], 0) + 1
    pick = max(votes.items(), key=lambda kv: (kv[1], -[c["candidate_id"] for c in feas].index(kv[0])))[0] if votes else (top and top["candidate_id"])
    chosen = next((c for c in feas if c["candidate_id"] == pick), None)
    return {"trip_id": t["trip_id"], "delivery_id": t["delivery_id"], "state_version": t["state_version"], "turns": turns, "votes": votes,
            "proposal": chosen and {"candidate_id": chosen["candidate_id"], "label": chosen["label"], "eta": chosen["eta"],
                                    "lateness_min": chosen["lateness_min"], "supporters": votes.get(pick, 0)},
            "note": "Rule-based role agents over live evidence; a human approves through the normal action loop."}


@router.get("/candidates")
def candidates():
    with SessionLocal() as s:
        trips = [p.payload for p in s.scalars(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip"))]
    trips.sort(key=lambda t: -t["risk"]["R"])
    return [{"trip_id": t["trip_id"], "delivery_id": t["delivery_id"], "risk": round(t["risk"]["R"]), "late": round(t.get("lateness_min", 0))} for t in trips[:8]]


@router.post("/{trip_id}")
def convene(trip_id: str):
    d = debate(_trip(trip_id))
    now = datetime.now(timezone.utc).isoformat()
    for i, tr in enumerate(d["turns"]):
        emit("workflow.v1", f"warroom:{trip_id}", {"event_type": "agent.turn", "run_id": sim.run_id, "trip_id": trip_id, "seq": i, **tr, "at": now})
    return d
