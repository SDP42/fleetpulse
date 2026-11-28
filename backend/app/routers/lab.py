"""Scenario Lab API — buttons and plain-English commands that inject disruptions into the live run."""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .. import ledger
from ..features import lab
from ..simulator import sim

router = APIRouter(prefix="/api/lab")


class Inject(BaseModel):
    kind: str
    target: str | None = None
    value: float | None = None


class Command(BaseModel):
    text: str = Field(min_length=3, max_length=200)


@router.get("/kinds")
def kinds():
    return lab.KINDS


def _run(kind: str, target: str | None, value: float | None, source: str) -> dict:
    try:
        events = lab.build(kind, target, value)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    for ev in events:
        sim.inject(ev)
    ledger.append(sim.run_id, "lab.inject", kind, {"target": target, "value": value, "events": [e["event_id"] for e in events],
                                                   "source": source}, actor="scenario-lab")
    return {"injected": len(events), "kind": kind, "target": target, "value": value,
            "event_ids": [e["event_id"] for e in events], "clock_ist": sim.status()["clock_ist"]}


@router.post("/inject")
def inject(body: Inject):
    return _run(body.kind, body.target, body.value, "button")


@router.post("/command")
def command(body: Command):
    try:
        parsed = lab.parse(body.text)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None
    return {"understood": parsed, **_run(parsed["kind"], parsed["target"], parsed["value"], f"text: {body.text}")}
