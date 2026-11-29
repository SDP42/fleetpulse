"""Field apps: customer tracking page and driver app.

Customer: a signed, unguessable token per delivery (HMAC — no names, phones or addresses in the link)
shows an honest ETA window and lets the customer pick a later slot or a safe-drop option; that choice
becomes a `customer.reschedule` event in the pipeline.

Driver: current assignment, next stop, hazards on route, handoff orders from approved automations, and
one-tap field reports (road blocked, bay full, flooding, vehicle issue) that enter the stream as
human-sourced sensor events. A single driver report counts as one probe — it cannot open a city
waterlogging alert on its own (needs ≥3 independent vehicles).
"""
from __future__ import annotations

import hashlib
import hmac
import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from fleetpulse_processor.reference import HOTSPOTS, TRIP_HOTSPOTS, ZONES

from .. import ledger
from ..db import SessionLocal
from ..models import AutomationRun, Projection
from ..simulator import sim

router = APIRouter(prefix="/api")
SECRET = os.environ.get("FP_TRACK_SECRET", "dev-only-secret-change-me").encode()
IST = timezone(timedelta(hours=5, minutes=30))


def token_for(delivery_id: str) -> str:
    return delivery_id + "." + hmac.new(SECRET, delivery_id.encode(), hashlib.sha256).hexdigest()[:20]


def _check(token: str) -> str:
    delivery_id, _, _sig = token.partition(".")
    if not hmac.compare_digest(token_for(delivery_id), token):
        raise HTTPException(404, "unknown tracking link")
    return delivery_id


def _trip_by_delivery(delivery_id: str) -> dict:
    with SessionLocal() as s:
        rows = s.scalars(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip")).all()
    t = next((r.payload for r in rows if r.payload["delivery_id"] == delivery_id), None)
    if not t:
        raise HTTPException(404, "delivery not active")
    return t


def _hm(iso: str) -> str:
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(IST).strftime("%H:%M")


# ------------------------------------------------------------------ customer tracking
@router.get("/track-links")
def track_links():
    """Dispatcher helper: tracking links for active deliveries (would be sent by SMS/WhatsApp)."""
    with SessionLocal() as s:
        rows = s.scalars(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip")).all()
    return [{"delivery_id": r.payload["delivery_id"], "token": token_for(r.payload['delivery_id']),
             "url": f"/track/{token_for(r.payload['delivery_id'])}"} for r in rows]


@router.get("/track/{token}")
def track(token: str):
    t = _trip_by_delivery(_check(token))
    late = t["lateness_min"]
    slots = []
    if late > 0:
        base = datetime.fromisoformat(t["eta_interval"][1].replace("Z", "+00:00"))
        for add in (10, 40, 90):
            start = (base + timedelta(minutes=add)).replace(second=0, microsecond=0)
            slots.append({"id": f"slot-{add}", "label": f"{start.astimezone(IST):%H:%M}–{(start + timedelta(minutes=30)).astimezone(IST):%H:%M}",
                          "new_deadline": (start + timedelta(minutes=30)).isoformat()})
    weather = "Heavy rain on the route — your driver is taking a safer road." if t.get("hazards_on_route") else None
    return {"delivery_id": t["delivery_id"], "status": "on the way" if t["status"] == "en_route" else t["status"],
            "eta_window": f"{_hm(t['eta_interval'][0])}–{_hm(t['eta_interval'][1])}", "promised_by": _hm(t["deadline"]),
            "running_late_min": round(late) if late > 0 else 0,
            "message": ("We're running a little late — sorry. Pick what suits you below." if late > 0
                        else "On track for your delivery window."),
            "notice": weather, "reschedule_options": slots,
            "safe_drop_options": ["Leave with building security", "Leave at reception", "Call me on arrival"],
            "choice": t.get("customer_reschedule"),
            "privacy": "No driver name, plate or exact position is shown — the van appears only on a ~500 m grid.",
            **_customer_extras(t)}


def _customer_extras(t: dict) -> dict:
    """Customer-safe live view: coarse van position, drop point, progress and the customer-visible case updates."""
    from .cases import thread
    from .geo import live as geo_live
    from ..features import routing
    v = next((x for x in geo_live()["vehicles"] if x["vehicle_id"] == t["vehicle_id"]), None)
    coarse = None if not v else {"lat": round(v["lat"] / 0.005) * 0.005, "lon": round(v["lon"] / 0.005) * 0.005}
    r = routing.planned()["routes"].get(t["vehicle_id"]) or {}
    drop = {"lat": r["to"][0], "lon": r["to"][1], "name": r.get("to_name")} if r.get("to") else None
    total = r.get("distance_km")
    try:
        case = thread(t["trip_id"])
        stages = case["stages"]
        updates = [{"at": e["at"], "text": e["title"]} for e in case["events"] if "customer" in (e.get("seen_by") or [])]
    except LookupError:
        stages, updates = [], []
    return {"van_approx": coarse, "drop": drop, "remaining_km": round(t["remaining_km"], 1),
            "route_km": total, "stages": stages, "updates": updates[-6:], "customer": t.get("customer"), "load": t.get("load")}


class CustomerChoice(BaseModel):
    option: str
    new_deadline: str | None = None


@router.post("/track/{token}")
def track_choice(token: str, body: CustomerChoice):
    delivery_id = _check(token)
    t = _trip_by_delivery(delivery_id)
    eid = f"CUST-{uuid.uuid4().hex[:8]}"
    if body.new_deadline:
        sim.inject({"schema_version": "1.0", "event_id": eid, "event_type": "customer.reschedule", "source": "tracking-page",
                    "entity_id": delivery_id, "trip_id": t["trip_id"], "trace_id": eid,
                    "payload": {"delivery_id": delivery_id, "new_deadline": body.new_deadline, "option": body.option}})
    ledger.append(sim.run_id, "customer.choice", delivery_id, {"option": body.option, "new_deadline": body.new_deadline,
                                                              "event_id": eid}, actor="customer")
    return {"accepted": True, "event_id": eid, "option": body.option}


# ------------------------------------------------------------------ driver app
@router.get("/driver/{vehicle_id}")
def driver_view(vehicle_id: str):
    vid = vehicle_id.upper()
    with SessionLocal() as s:
        rows = s.scalars(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip")).all()
        orders = s.scalars(select(AutomationRun).where(AutomationRun.run_id == sim.run_id,
                                                        AutomationRun.rule == "reassign_vehicle",
                                                        AutomationRun.status == "approved")).all()
    trip = next((r.payload for r in rows if r.payload["vehicle_id"] == vid), None)
    st = sim.processor.vehicles.get(vid, {})
    handoffs = []
    for o in orders:
        to, frm = o.payload["candidate_id"].split(":", 1)[1], o.payload.get("from_vehicle")
        if vid in (to, frm):
            handoffs.append({"trip_id": o.payload["trip_id"], "from": frm, "to": to,
                             "role": "receive the load" if vid == to else "hand over the load", "summary": o.summary})
    hazards = []
    if trip:
        hazards = [HOTSPOTS[h]["name"] for h in TRIP_HOTSPOTS.get(trip["trip_id"], []) if h in sim.processor.hazards.active]
    return {"vehicle_id": vid, "clock_ist": sim.status()["clock_ist"],
            "assignment": None if not trip else {
                "trip_id": trip["trip_id"], "delivery_id": trip["delivery_id"], "customer": trip.get("customer"),
                "load": trip.get("load"), "bay": ZONES.get(trip["zone_id"], {}).get("name", trip["zone_id"]),
                "eta": _hm(trip["eta"]), "due": _hm(trip["deadline"]), "late_min": round(trip["lateness_min"]),
                "remaining_km": trip["remaining_km"], "reasons": trip["reason_codes"]},
            "battery": {"soc_pct": (st.get("ev") or {}).get("soc_pct"), "temp_c": (st.get("ev") or {}).get("battery_temp_c")},
            "hazards_on_route": hazards, "handoffs": handoffs,
            "new_jobs": [{"at": e["at"], "place": e["payload"].get("place"), "lat": e["payload"].get("lat"),
                          "lon": e["payload"].get("lon"), "window": e["payload"].get("window"), "from": e["actor"]}
                         for e in ledger.entries(sim.run_id, 200) if e["kind"] == "dispatch.assign" and e["ref"] == vid][:3],
            "emergency": _emergency_for(vid),
            "messages": [{"at": e["at"], "from": e["actor"], "text": e["payload"].get("message")}
                         for e in ledger.entries(sim.run_id, 200) if e["kind"] == "command.broadcast"
                         and e["payload"].get("audience") == "drivers"][:3],
            "safety_note": "Never use the app while driving. Reports are for when the vehicle is stopped."}


def _emergency_for(vid: str) -> list[dict]:
    """Corridor yield advisories from pulse-city (emergency.yield) for this van, newest first."""
    from ..models import EventLog
    with SessionLocal() as s:
        rows = s.scalars(select(EventLog).where(EventLog.run_id == sim.run_id, EventLog.event_type == "emergency.yield",
                                                EventLog.vehicle_id == vid).order_by(EventLog.id.desc()).limit(2)).all()
    return [r.payload.get("payload", {}) for r in rows]


class DriverReport(BaseModel):
    kind: Literal["road_blocked", "bay_full", "flooding", "vehicle_issue"]
    note: str | None = None


@router.post("/driver/{vehicle_id}/report")
def driver_report(vehicle_id: str, body: DriverReport):
    vid = vehicle_id.upper()
    st = sim.processor.vehicles.get(vid, {})
    gps = st.get("gps") or {}
    trip = next((t for t in sim.processor.trips.values() if t["vehicle_id"] == vid), None)
    eid = f"DRV-{uuid.uuid4().hex[:8]}"
    base = {"schema_version": "1.0", "event_id": eid, "source": f"driver-app:{vid}", "trace_id": eid, "vehicle_id": vid}
    if body.kind == "road_blocked":
        ev = {**base, "event_type": "road.status", "entity_id": "SEG-12",
              "payload": {"segment_id": next(iter(trip["route_segments"]), "SEG-12") if trip else "SEG-12",
                          "mean_speed_kph": 6.0, "baseline_speed_kph": 38, "distinct_vehicles": 1}}
    elif body.kind == "bay_full":
        z = trip["zone_id"] if trip else "Z-1"
        ev = {**base, "event_type": "zone.status", "entity_id": z,
              "payload": {"zone_id": z, "capacity": 1, "occupied": 1, "held": 0, "expected_wait_min": 15,
                          "max_vehicle_length_m": ZONES[z]["max_vehicle_length_m"], "state_version": 900}}
    elif body.kind == "flooding":
        if not gps:
            raise HTTPException(409, "no position yet")
        ev = {**base, "event_type": "vehicle.gps", "entity_id": vid,
              "payload": {**{k: gps[k] for k in ("lat", "lon")}, "speed_kph": 3.0, "segment_id": gps.get("segment_id", "?"),
                          "position_quality": "driver-reported flooding"}}
    else:
        ev = {**base, "event_type": "vehicle.health", "entity_id": vid,
              "payload": {"profile_id": "driver-report", "fault_flags": ["DRV_REPORT"], "engine_temp_c": None}}
    sim.inject(ev)
    ledger.append(sim.run_id, "driver.report", vid, {"kind": body.kind, "note": (body.note or "")[:200], "event_id": eid},
                  actor=f"driver:{vid}")
    return {"accepted": True, "event_id": eid, "entered_pipeline_as": ev["event_type"],
            "note": "One report counts as one probe; independent confirmations raise confidence."}


class VoiceIn(BaseModel):
    text: str
    lang: str = "en-IN"


@router.post("/driver/{vehicle_id}/voice")
async def driver_voice(vehicle_id: str, body: VoiceIn):
    """Hands-free report: transcript → intent → stream evidence and/or a Command issue; reply is spoken back."""
    from ..features import voice
    from ..hub import hub
    from ..kafka_bridge import emit
    vid = vehicle_id.upper()
    c = voice.classify(body.text[:400])
    routed = None
    if c["intent"] in voice.STREAM_KINDS:
        try:
            routed = driver_report(vid, DriverReport(kind=c["intent"], note=f"voice: {body.text[:160]}"))
        except HTTPException as e:
            routed = {"accepted": False, "detail": e.detail}
    ev = {"event_type": "driver.voice", "run_id": sim.run_id, "vehicle_id": vid, "transcript": body.text[:400],
          "lang": body.lang, **c, "routed": routed, "at": datetime.now(timezone.utc).isoformat()}
    if c["intent"] != "unknown":
        ledger.append(sim.run_id, "driver.voice", vid, ev, actor=f"driver:{vid}")
        emit("workflow.v1", f"voice:{vid}", ev)
        await hub.publish("command", ev)
    return {**c, "reply": voice.REPLIES[c["intent"]], "routed": routed}
