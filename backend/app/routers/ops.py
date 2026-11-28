"""Operations planning: smart charging, loading-bay booking, predictive maintenance, promise quotes."""
from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from fleetpulse_processor.reference import VEHICLES

from ..db import get_db
from ..features import charging, maintenance, promise, yard
from ..simulator import sim

router = APIRouter(prefix="/api/ops")


@router.get("/charging-plan")
def charging_plan(arrive_hour: int = Query(18, ge=0, le=23), next_shift_hour: int = Query(8, ge=0, le=23),
                  chargers: int = Query(2, ge=1, le=20), shift_km: float = Query(90, ge=10, le=400)):
    """Overnight charging plan for every EV vs plugging in on arrival."""
    socs = {vid: (sim.processor.vehicles.get(vid, {}).get("ev") or {}).get("soc_pct", 50.0)
            for vid, ref in VEHICLES.items() if ref["type"] == "ev"}
    return charging.plan(socs, arrive_hour=arrive_hour, next_shift_hour=next_shift_hour, chargers=chargers, shift_km=shift_km)


class HoldIn(BaseModel):
    zone_id: str
    start: datetime
    minutes: int = Field(20, ge=5, le=120)
    trip_id: str | None = None
    vehicle_id: str | None = None
    request_id: str = Field(default_factory=lambda: uuid.uuid4().hex)
    actor_alias: str = "dispatcher-1"


@router.get("/yard")
def yard_schedule():
    """Bays with their holds (expired holds swept first)."""
    return yard.schedule(sim.run_id)


@router.post("/yard/holds")
def yard_hold(body: HoldIn):
    """Atomic hold: 201 committed · 200 idempotent replay · 409 slot taken (+ alternatives) · 422 invalid."""
    code, out = yard.request_hold(sim.run_id, body.request_id, body.zone_id, body.start, body.minutes, body.trip_id,
                                  body.vehicle_id, body.actor_alias)
    return JSONResponse(out, status_code=code)


@router.post("/yard/holds/{hold_id}/{action}")
def yard_transition(hold_id: int, action: str, actor_alias: str = "dispatcher-1"):
    """Convert a hold on arrival or release it."""
    to = {"convert": "converted", "release": "released"}.get(action)
    if not to:
        return JSONResponse({"reason": "action must be convert or release"}, status_code=422)
    code, out = yard.transition(hold_id, to, actor_alias)
    return JSONResponse(out, status_code=code)


@router.get("/maintenance")
def maintenance_prognosis(db: Session = Depends(get_db)):
    """Minutes until each vehicle crosses warning/critical thresholds at the current trend."""
    return maintenance.prognosis(db, sim.run_id)


@router.get("/promise")
def promise_quote(lat: float = 19.0596, lon: float = 72.8295, service_min: float = 6.0, zone_wait_min: float = 0.0):
    """Quote a keepable delivery window for a new order at (lat, lon)."""
    return promise.quote(lat, lon, service_min, zone_wait_min)


@router.post("/demo/start")
async def demo_start():
    """Start the narrated live demo simulation (resets the scenario)."""
    from ..features import demo
    return demo.start()


@router.post("/demo/stop")
async def demo_stop():
    from ..features import demo
    return demo.stop()


@router.get("/demo")
def demo_status():
    from ..features import demo
    return demo.status()
