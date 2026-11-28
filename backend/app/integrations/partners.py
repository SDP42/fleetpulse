"""Outbound partner calls made when an automation actually executes.

Base URLs come from environment variables, defaulting to the local partner sandbox (clones). Swapping a
clone for a real provider = setting its URL (and credentials) — no code change.

    FP_CPO_URL, FP_EWB_URL, FP_INSURER_URL, FP_DEALER_URL, FP_MSG_URL, FP_YARD_URL, FP_CITY_URL
    FP_WEBHOOK_URL   Slack / Discord / Teams-compatible incoming webhook for approvals (optional)
"""
from __future__ import annotations

import hashlib
import os
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from fleetpulse_processor.reference import STATIONS

from ..config import settings

SANDBOX = os.environ.get("FP_SANDBOX_URL", "http://127.0.0.1:8000/sandbox")
PLATES = {"EV-07": "MH01ZZ0707", "EV-02": "MH01ZZ0202", "EV-03": "MH01ZZ0303", "EV-05": "MH43ZZ0505", "V-03": "MH02ZZ0003"}


def base(name: str, default_path: str) -> str:
    return os.environ.get(f"FP_{name}_URL", f"{SANDBOX}/{default_path}")


async def _post(url: str, body: dict) -> dict[str, Any]:
    try:
        async with httpx.AsyncClient(timeout=6) as c:
            r = await c.post(url, json=body)
            return {"url": url, "http_status": r.status_code, "response": r.json() if r.content else None,
                    "target": "sandbox clone" if url.startswith(SANDBOX) else "external"}
    except (httpx.HTTPError, ValueError) as e:
        return {"url": url, "error": type(e).__name__, "target": "unreachable"}


async def webhook(text: str) -> dict | None:
    url = os.environ.get("FP_WEBHOOK_URL")
    if not url:
        return None
    return await _post(url, {"text": text, "content": text})  # Slack uses "text", Discord uses "content"


async def dispatch(rule: str, item_id: int, payload: dict) -> dict[str, Any] | None:
    """Perform the partner-side effect of an executed/approved automation."""
    now = datetime.now(timezone.utc)
    if rule == "charger_soft_hold":
        sid = payload["candidate"].split(":", 1)[1]
        return await _post(base("CPO", "ocpi/2.2.1/commands") + "/RESERVE_NOW",
                           {"reservation_id": f"FP-{item_id}", "location_id": sid, "evse_uid": f"{sid}-1",
                            "expiry_date": (now + timedelta(minutes=15)).isoformat()})
    if rule == "bay_soft_hold":
        return await _post(base("YARD", "yard/v1") + "/holds",
                           {"zone_id": payload["candidate"].split(":", 1)[1], "trip_id": payload.get("trip_id"),
                            "requested_by": "fleetpulse-automation"})
    if rule == "customer_eta_notice":
        from ..db import SessionLocal
        from ..features.partners import customer_message
        from ..simulator import sim
        with SessionLocal() as db:
            msg = customer_message(db, sim.run_id, payload["trip_id"], "en")
        if not msg.get("send"):
            return {"skipped": msg.get("reason")}
        return await _post(base("MSG", "messaging/v1") + "/messages",
                           {"to": f"customer-of-{payload['trip_id']}", "channel": "whatsapp", "text": msg["text"]})
    if rule == "dealer_slot_draft":
        return await _post(base("DEALER", "dealer/v1") + "/bookings",
                           {"vehicle_id": payload["vehicle_id"], "registration": PLATES.get(payload["vehicle_id"]),
                            "job": "cooling system + vibration inspection", "status": "draft"})
    if rule == "remove_from_service":
        return await _post(base("DEALER", "dealer/v1") + "/bookings",
                           {"vehicle_id": payload["vehicle_id"], "registration": PLATES.get(payload["vehicle_id"]),
                            "job": "critical fault inspection", "status": "confirmed"})
    if rule == "city_hazard_broadcast":
        out = await _post(base("CITY", "city/v1") + "/alerts",
                          {"type": "waterlogging", "hotspot": payload["hotspot"], "confidence": payload["confidence"],
                           "rain_mm_h": payload["rain_mm_h"], "source": "FleetPulse anonymised fleet probes"})
        await webhook(f"🌧️ FleetPulse: probable waterlogging at {payload['hotspot']} (confidence {payload['confidence']:.0%})")
        return out
    if rule == "ewaybill_partB":
        return await _post(base("EWB", "ewaybill/v1.03/ewayapi") + "/VEHEWB",
                           {"ewbNo": "SYN" + str(int(hashlib.sha1(payload["trip_id"].encode()).hexdigest(), 16) % 10**9).zfill(9),
                            "vehicleNo": PLATES.get(payload["vehicle_id"], "MH01ZZ0000")})
    if rule == "insurer_fnol":
        return await _post(base("INSURER", "insurer/v1") + "/fnol", payload)
    return None


def registry() -> list[dict[str, Any]]:
    def mode(name: str) -> str:
        return "external" if os.environ.get(f"FP_{name}_URL") else "sandbox clone"
    return [
        {"name": "Open-Meteo weather", "kind": "real", "license": "CC BY 4.0", "auth": "none", "used_for": "live rain → waterlogging confidence"},
        {"name": "OSRM routing (OpenStreetMap)", "kind": "real", "license": "ODbL", "auth": "none", "used_for": "road distance/time to chargers and stops"},
        {"name": "OpenStreetMap charging stations", "kind": "real (open data)", "license": "ODbL", "auth": "none", "used_for": "nearest public chargers"},
        {"name": "Claude (Anthropic)", "kind": "real", "license": "commercial API",
         "auth": "configured" if settings.anthropic_api_key or os.environ.get("ANTHROPIC_API_KEY") else "not configured → offline planner",
         "used_for": "ops copilot reasoning"},
        {"name": "Charge-point operator (OCPI 2.2.1)", "kind": mode("CPO"), "license": "OCPI spec (CC BY-ND)", "auth": "token", "used_for": "charger soft-holds"},
        {"name": "NIC e-way bill (Part-B update)", "kind": mode("EWB"), "license": "public API docs", "auth": "GSP credentials", "used_for": "vehicle change filing"},
        {"name": "Insurer FNOL intake", "kind": mode("INSURER"), "license": "—", "auth": "partner key", "used_for": "claims"},
        {"name": "Dealer service booking", "kind": mode("DEALER"), "license": "—", "auth": "partner key", "used_for": "maintenance slots"},
        {"name": "Messaging gateway (SMS/WhatsApp-style)", "kind": mode("MSG"), "license": "—", "auth": "provider key", "used_for": "customer ETA notices"},
        {"name": "Bay & yard manager", "kind": mode("YARD"), "license": "—", "auth": "site key", "used_for": "loading-bay holds"},
        {"name": "City control room", "kind": mode("CITY"), "license": "—", "auth": "agency key", "used_for": "waterlogging alerts"},
        {"name": "Team chat webhook (Slack/Discord/Teams)", "kind": "external" if os.environ.get("FP_WEBHOOK_URL") else "not configured",
         "license": "—", "auth": "webhook URL", "used_for": "approval requests, city alerts"},
    ]
