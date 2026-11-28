"""AI endpoints: Ops Copilot (agentic RAG + SQL) and ML health anomaly scores."""
from fastapi import APIRouter
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from fleetpulse_processor.reference import VEHICLES

from ..ai import anomaly, copilot, rag
from ..simulator import sim

router = APIRouter(prefix="/api/ai")


class Ask(BaseModel):
    question: str = Field(min_length=2, max_length=800)
    history: list[dict] = Field(default_factory=list, max_length=16)
    role: str = Field("dispatcher", max_length=20)


@router.post("/copilot")
async def ask(body: Ask):
    return await run_in_threadpool(copilot.ask, body.question, body.history, body.role)


_anom_cache: dict = {"at": 0.0, "run": None, "val": None}


@router.get("/anomalies")
def anomalies():
    """Isolation-forest score per vehicle; cached 2 s because every persona polls it."""
    import time
    if _anom_cache["val"] is not None and time.time() - _anom_cache["at"] < 2 and _anom_cache["run"] == sim.run_id:
        return _anom_cache["val"]
    out = []
    for vid, ref in VEHICLES.items():
        st = sim.processor.vehicles.get(vid, {})
        reading = {**(st.get("health") or {}), **(st.get("ev") or {}), "speed_kph": (st.get("gps") or {}).get("speed_kph", 0)}
        out.append({"vehicle_id": vid, **anomaly.score(ref["profile"], reading)})
    val = sorted(out, key=lambda x: -x.get("anomaly_score", -1))
    _anom_cache.update(at=time.time(), run=sim.run_id, val=val)
    return val


@router.get("/playbook")
def playbook(q: str):
    return rag.search(q, k=5)
