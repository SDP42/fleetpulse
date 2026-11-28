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


# ------------------------------------------------------------------ free EV finder + assignment (connected to the driver app)
@router.get("/free-evs")
def free_evs(lat: float = 19.0596, lon: float = 72.8295, trip_km: float = Query(8.0, ge=0.5, le=80)):
    """Idle electric vans ranked for a job at (lat, lon): road-ish distance, battery after the job, health."""
    import math
    from ..routers.ai import anomalies
    busy = {t["vehicle_id"] for t in sim.processor.trips.values() if t["status"] != "completed"}
    an = {a["vehicle_id"]: a for a in anomalies()}
    out = []
    for vid, ref in VEHICLES.items():
        if ref["type"] != "ev":
            continue
        st = sim.processor.vehicles.get(vid, {})
        g, ev = st.get("gps") or {}, st.get("ev") or {}
        p = (g.get("lat", ref["home"][0]), g.get("lon", ref["home"][1]))
        km = math.hypot((p[0] - lat) * 111, (p[1] - lon) * 105) * 1.35
        soc = ev.get("soc_pct")
        need = (km + trip_km) * ref.get("kwh_per_km", 0.35) / ref.get("usable_kwh", 50) * 100
        after = None if soc is None else round(soc - need, 1)
        reasons = []
        if vid in busy:
            reasons.append("on a trip")
        if after is not None and after < 10:
            reasons.append(f"would arrive at {after}% (< 10% reserve)")
        if an.get(vid, {}).get("flagged") and an[vid]["anomaly_score"] >= 0.6:
            reasons.append("health check pending")
        if (ev.get("battery_temp_c") or 0) >= 45:
            reasons.append("battery hot")
        out.append({"vehicle_id": vid, "model": ref["model"], "hub": ref.get("hub"), "lat": p[0], "lon": p[1],
                    "soc_pct": soc, "battery_temp_c": ev.get("battery_temp_c"), "pickup_km": round(km, 1),
                    "pickup_min": round(km / 24 * 60), "soc_after_pct": after, "available": not reasons, "why_not": reasons})
    out.sort(key=lambda x: (not x["available"], x["pickup_km"]))
    return {"job": {"lat": lat, "lon": lon, "trip_km": trip_km}, "vehicles": out,
            "assumptions": "Pickup distance = straight line × 1.35 urban detour at 24 km/h; energy from each van's kWh/km."}


class AssignIn(BaseModel):
    vehicle_id: str
    lat: float
    lon: float
    place: str = "New order"
    window: str | None = None
    actor_alias: str = "dispatcher-1"


@router.post("/assign")
async def assign(body: AssignIn):
    """Assign a new job to a free van. Published to Kafka workflow.v1; the driver app shows it as a new job."""
    from .. import ledger
    from ..hub import hub
    from ..kafka_bridge import emit
    ev = {"event_type": "dispatch.assign", "run_id": sim.run_id, "vehicle_id": body.vehicle_id.upper(), "place": body.place,
          "lat": body.lat, "lon": body.lon, "window": body.window, "actor": body.actor_alias,
          "at": datetime.utcnow().isoformat() + "Z"}
    emit("workflow.v1", body.vehicle_id.upper(), ev)
    ledger.append(sim.run_id, "dispatch.assign", body.vehicle_id.upper(), ev, actor=body.actor_alias)
    await hub.publish("command", ev)
    return ev


@router.get("/yard/board")
def yard_board():
    """Hub-level yard board: live bay state from the stream + arrivals + seeded operating history (labelled synthetic)."""
    import random
    from datetime import timedelta
    from fleetpulse_processor.reference import HUBS, ZONES, TRIPS
    sched = yard.schedule(sim.run_id)
    now = datetime.fromisoformat(sim.status()["clock_utc"].replace("Z", "+00:00"))
    hubs = {}
    for hid, h in HUBS.items():
        rnd = random.Random(hid)
        bays = []
        for zid, z in ZONES.items():
            if z.get("hub") != hid:
                continue
            live = sim.processor.zones.get(zid) or {}
            served = rnd.randint(9, 26) + int(sim.status()["progress"] * rnd.randint(2, 6))
            bays.append({"zone_id": zid, "name": z["name"], "max_vehicle_length_m": z["max_vehicle_length_m"],
                         "max_dwell_min": z["max_dwell_min"], "occupied": live.get("occupied", 0), "held": live.get("held", 0),
                         "wait_min": live.get("expected_wait_min", 0), "feed_at": live.get("at").isoformat() if live.get("at") else None,
                         "holds": [x for x in sched.get(zid, {}).get("holds", []) if x["status"] == "held"],
                         "served_today": served, "avg_dwell_min": round(rnd.uniform(11, 24), 1),
                         "utilisation_pct": rnd.randint(48, 92)})
        arrivals = []
        for tid, t in sim.processor.trips.items():
            if ZONES.get(t["zone_id"], {}).get("hub") == hid and t["status"] != "completed":
                proj = sim.processor.last_state.get(tid) if hasattr(sim.processor, "last_state") else None
                arrivals.append({"trip_id": tid, "delivery_id": t["delivery_id"], "vehicle_id": t["vehicle_id"], "zone_id": t["zone_id"]})
        profile = [max(5, min(100, int(55 + 30 * (1 if 10 <= hr <= 13 or 17 <= hr <= 20 else -0.4) + rnd.uniform(-12, 12)))) for hr in range(7, 23)]
        hubs[hid] = {"hub": hid, **h, "bays": bays, "arrivals": arrivals, "hourly_utilisation": profile, "hours": list(range(7, 23)),
                     "busy": sum(b["occupied"] + b["held"] >= 1 for b in bays)}
    # attach live ETA from projections
    from ..db import SessionLocal
    from ..models import Projection
    from sqlalchemy import select as _sel
    with SessionLocal() as s:
        proj = {p.entity_id: p.payload for p in s.scalars(_sel(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip"))}
    for h in hubs.values():
        for a in h["arrivals"]:
            p = proj.get(a["trip_id"])
            if p:
                a |= {"eta": p["eta"], "late_min": p["lateness_min"], "band": p["risk"]["band"]}
        h["arrivals"].sort(key=lambda a: a.get("eta") or "9")
    return {"clock_utc": now.isoformat(), "hubs": list(hubs.values()),
            "note": "Bay occupancy, waits and holds are live from the stream; served/dwell/utilisation history is seeded synthetic."}


@router.get("/chargers/truth")
def charger_truth():
    """Charger Truth Layer view: each station's status feed next to what the fleet's own sessions say."""
    from fleetpulse_processor.reference import STATIONS
    out = []
    for sid, ref in STATIONS.items():
        live = sim.processor.stations.get(sid) or {}
        tr = sim.processor.truth.assess(sid)
        recent = [{"at": o["at"].isoformat(), "ok": o["ok"], "kw_delivered": o["kw_delivered"], "kw_rated": o["kw_rated"],
                   "reason": o["reason"], "vehicle_id": o["vehicle_id"]} for o in list(sim.processor.truth.obs.get(sid, ()))[-12:]]
        verdict = "ghost" if tr["ghost"] else "derated" if tr["derated"] else "trusted" if tr["observations"] else "unrated"
        out.append({"station_id": sid, "name": ref["name"], "lat": ref["lat"], "lon": ref["lon"], "connector": ref["connector"],
                    "feed_status": live.get("status"), "ports": live.get("total_ports"), "occupied": live.get("occupied_ports"),
                    "queue": live.get("queue_count"), "rated_kw": live.get("effective_kw"), **tr, "verdict": verdict, "recent": recent})
    return {"stations": out, "rules": {"ghost": "last 3 sessions failed while the feed says online",
                                       "derated": "median delivered/rated < 60 % over the last 3 sessions",
                                       "window": "rolling 24 h of fleet sessions"}}
