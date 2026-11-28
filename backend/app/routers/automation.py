"""Automation center API: policy catalogue, decisions log, approvals and undo."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..automation import engine
from ..automation.policy import catalogue
from ..simulator import sim

router = APIRouter(prefix="/api/automation")


@router.get("/policy")
def policy():
    return catalogue()


@router.get("/runs")
def runs():
    rows = engine.list_runs(sim.run_id)
    summary = {}
    for r in rows:
        summary[r["status"]] = summary.get(r["status"], 0) + 1
    return {"run_id": sim.run_id, "summary": summary, "items": rows}


class Decision(BaseModel):
    decision: str
    actor_alias: str = "dispatcher-1"


@router.post("/runs/{item_id}")
async def decide(item_id: int, body: Decision):
    try:
        return await engine.decide(item_id, body.decision, body.actor_alias)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None
    except ValueError as e:
        raise HTTPException(409, str(e)) from None
