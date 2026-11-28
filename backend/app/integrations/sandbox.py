"""Partner sandbox — working clones of the external systems FleetPulse talks to.

Real partner APIs need contracts and credentials we cannot obtain inside a hackathon, so each partner is
cloned here as a small HTTP service whose request/response *shapes* follow the public standard or the
publicly documented interface. FleetPulse calls them over HTTP via `integrations.partners`; pointing the
base URL at a real provider is the only change needed later.

Clones: OCPI 2.2.1 charge-point operator · NIC e-way bill Part-B · insurer FNOL intake · dealer service
booking · messaging gateway (SMS/WhatsApp-style) · bay & yard manager · city control room inbox.
Everything is in-memory, synthetic and clearly labelled `sandbox: true`.
"""
from __future__ import annotations

import hashlib
import itertools
import json
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/sandbox", tags=["partner sandbox (clones)"])
_ids = itertools.count(1001)
STORE: dict[str, list[dict[str, Any]]] = {k: [] for k in ("cpo", "ewaybill", "insurer", "dealer", "messages", "yard", "city")}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _rec(kind: str, body: dict) -> dict:
    body = {**body, "sandbox": True, "received_at": _now().isoformat()}
    STORE[kind].insert(0, body)
    del STORE[kind][200:]
    return body


@router.get("/{kind}/inbox")
def inbox(kind: str):
    if kind not in STORE:
        raise HTTPException(404, "unknown sandbox")
    return {"partner": kind, "count": len(STORE[kind]), "items": STORE[kind][:50]}


# ---------------------------------------------------------------- OCPI 2.2.1 charge-point operator (clone)
class ReserveNow(BaseModel):
    response_url: str = "http://fleetpulse.local/ocpi/callback"
    token: dict = Field(default_factory=lambda: {"uid": "FLEETPULSE-DEMO", "type": "APP_USER"})
    expiry_date: str
    reservation_id: str
    location_id: str
    evse_uid: str | None = None


@router.post("/ocpi/2.2.1/commands/RESERVE_NOW")
def reserve_now(cmd: ReserveNow):
    taken = any(r["location_id"] == cmd.location_id and r["status"] == "RESERVED" and r["evse_uid"] == cmd.evse_uid
                for r in STORE["cpo"] if r.get("evse_uid"))
    result = "REJECTED" if taken else "ACCEPTED"
    _rec("cpo", {**cmd.model_dump(), "status": "RESERVED" if result == "ACCEPTED" else "REJECTED"})
    return {"status_code": 1000, "data": {"result": result, "timeout": 30}, "timestamp": _now().isoformat()}


@router.post("/ocpi/2.2.1/commands/CANCEL_RESERVATION")
def cancel_reservation(body: dict):
    for r in STORE["cpo"]:
        if r.get("reservation_id") == body.get("reservation_id"):
            r["status"] = "CANCELLED"
    return {"status_code": 1000, "data": {"result": "ACCEPTED", "timeout": 30}, "timestamp": _now().isoformat()}


# ---------------------------------------------------------------- NIC e-way bill Part-B (clone)
class PartB(BaseModel):
    ewbNo: str
    vehicleNo: str
    fromPlace: str = "Mumbai"
    fromState: int = 27
    reasonCode: str = "2"
    reasonRem: str = "Transhipment"
    transMode: str = "1"


@router.post("/ewaybill/v1.03/ewayapi/VEHEWB")
def update_part_b(body: PartB):
    if not body.vehicleNo[:2].isalpha() or len(body.vehicleNo) < 8:
        return {"status": "0", "error": {"errorCodes": "214", "message": "Invalid vehicle number format (sandbox)"}}
    valid = (_now() + timedelta(days=1)).strftime("%d/%m/%Y 11:59:00 PM")
    _rec("ewaybill", body.model_dump())
    return {"status": "1", "data": {"vehUpdDate": _now().strftime("%d/%m/%Y %I:%M:00 %p"), "validUpto": valid},
            "info": "Sandbox clone — no filing with the GST system."}


# ---------------------------------------------------------------- insurer FNOL intake (clone)
@router.post("/insurer/v1/fnol")
def fnol(body: dict):
    claim = f"SYN-CLM-{next(_ids)}"
    _rec("insurer", {**body, "claim_number": claim})
    return {"claim_number": claim, "status": "RECEIVED", "next_step": "adjuster_triage",
            "acknowledged_at": _now().isoformat()}


# ---------------------------------------------------------------- dealer service booking (clone)
@router.post("/dealer/v1/bookings")
def booking(body: dict):
    bid = f"SYN-SVC-{next(_ids)}"
    start = (_now() + timedelta(days=1)).replace(hour=16, minute=30, second=0, microsecond=0)  # 22:00 IST
    rec = _rec("dealer", {**body, "booking_id": bid, "status": body.get("status", "tentative"),
                          "slot_start": start.isoformat(), "slot_end": (start + timedelta(hours=3)).isoformat(),
                          "workshop": "Synthetic Authorised Service, Kurla"})
    return rec


# ---------------------------------------------------------------- messaging gateway (clone)
@router.post("/messaging/v1/messages")
def send_message(body: dict):
    mid = "SYN-MSG-" + hashlib.sha1(json.dumps(body, sort_keys=True).encode()).hexdigest()[:10]
    _rec("messages", {**body, "message_id": mid, "delivery": "delivered (sandbox)"})
    return {"message_id": mid, "status": "queued"}


# ---------------------------------------------------------------- bay & yard manager (clone)
@router.post("/yard/v1/holds")
def hold(body: dict):
    clash = next((h for h in STORE["yard"] if h["zone_id"] == body.get("zone_id") and h["status"] == "held"
                  and h.get("trip_id") != body.get("trip_id")), None)
    if clash:
        return {"status": "conflict", "held_by": clash["trip_id"]}
    rec = _rec("yard", {**body, "hold_id": f"SYN-HOLD-{next(_ids)}", "status": "held",
                        "expires_at": (_now() + timedelta(minutes=5)).isoformat()})
    return rec


# ---------------------------------------------------------------- city control room (clone)
@router.post("/city/v1/alerts")
def city_alert(body: dict):
    return _rec("city", {**body, "ticket": f"SYN-CITY-{next(_ids)}", "routed_to": "Ward L control room (sandbox)"})
