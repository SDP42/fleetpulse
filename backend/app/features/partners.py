"""Ready-made packets for the companies around a delivery.

Each function turns stream evidence FleetPulse already holds into the document another company would
otherwise assemble by hand. Partner APIs are mocked; payloads are illustrative and synthetic.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from fleetpulse_processor.reference import PROFILES, STATIONS, VEHICLES

from ..models import Action, EventLog, Projection

# Synthetic registration numbers (format only; not real vehicles)
PLATES = {"EV-07": "MH01ZZ0707", "EV-02": "MH01ZZ0202", "EV-03": "MH01ZZ0303", "EV-05": "MH43ZZ0505", "V-03": "MH02ZZ0003"}

# Emission factors (well-to-wheel, illustrative, cite in README):
GRID_KG_PER_KWH = 0.716   # India grid average, CEA CO2 baseline database v19 (approx.)
DIESEL_KG_PER_L = 3.17    # diesel WTW per GLEC Framework default (approx.)
DIESEL_L_PER_KM = 0.105   # small diesel LCV comparator (synthetic assumption)


def _seal(d: dict) -> dict:
    d["integrity"] = {"sha256": hashlib.sha256(json.dumps(d, sort_keys=True, default=str).encode()).hexdigest()}
    return d


def _rows(db: Session, run_id: str, **flt) -> list[EventLog]:
    q = select(EventLog).where(EventLog.run_id == run_id, EventLog.topic.like("raw.%"))
    for k, v in flt.items():
        q = q.where(getattr(EventLog, k) == v)
    return list(db.scalars(q.order_by(EventLog.event_time)))


def _trip(db: Session, run_id: str, trip_id: str) -> dict:
    row = db.scalar(select(Projection).where(Projection.run_id == run_id, Projection.kind == "trip",
                                             Projection.entity_id == trip_id))
    if not row:
        raise LookupError("trip not found")
    return row.payload


def _t(iso: str) -> datetime:
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


# ------------------------------------------------------------------ insurer
def fnol(db: Session, run_id: str, vehicle_id: str) -> dict[str, Any]:
    """First notice of loss from a harsh event: speed trace around it plus consistency checks."""
    events = [r for r in _rows(db, run_id, vehicle_id=vehicle_id) if r.event_type == "driving.event"]
    if not events:
        return {"status": "no_incident", "vehicle_id": vehicle_id, "message": "No harsh-event episode in this run."}
    ev = max(events, key=lambda r: r.payload["payload"]["severity"])
    t0 = _t(ev.event_time)
    gps = [r for r in _rows(db, run_id, vehicle_id=vehicle_id) if r.event_type == "vehicle.gps"
           and abs((_t(r.event_time) - t0).total_seconds()) <= 60]
    trace = [{"t_offset_s": round((_t(r.event_time) - t0).total_seconds()), "speed_kph": r.payload["payload"]["speed_kph"],
              "lat": r.payload["payload"]["lat"], "lon": r.payload["payload"]["lon"]} for r in gps]
    before = [x["speed_kph"] for x in trace if x["t_offset_s"] < 0]
    after = [x["speed_kph"] for x in trace if x["t_offset_s"] >= 0]
    sev = ev.payload["payload"]["severity"]
    checks = [
        {"check": "speed_trace_present", "ok": bool(trace)},
        {"check": "location_on_planned_segment", "ok": ev.payload["payload"].get("segment_id") is not None},
        {"check": "severity_below_crash_threshold", "ok": sev < 0.85, "detail": f"severity {sev}"},
        {"check": "no_overspeed_before_event", "ok": all(s <= (ev.payload['payload'].get('synthetic_limit_kph') or 60) for s in before)},
    ]
    return _seal({
        "packet": "insurer.fnol", "vehicle_id": vehicle_id, "plate": PLATES.get(vehicle_id), "event_id": ev.event_id,
        "event_time": ev.event_time, "kind": ev.payload["payload"]["kind"], "severity": sev,
        "classification": "near-miss / no impact" if sev < 0.85 else "possible impact — request adjuster",
        "speed_before_avg_kph": round(sum(before) / len(before), 1) if before else None,
        "speed_after_avg_kph": round(sum(after) / len(after), 1) if after else None,
        "speed_trace": trace, "consistency_checks": checks,
        "fraud_flags": [c["check"] for c in checks if not c["ok"]],
        "note": "Driver identity is not part of the stream; packet supports review, not fault determination.",
    })


# ------------------------------------------------------------------ OEM / dealer
def warranty(db: Session, run_id: str, vehicle_id: str) -> dict[str, Any]:
    """Misuse-vs-defect pre-assessment from duty cycle, thermal history and faults."""
    ref = VEHICLES.get(vehicle_id)
    if not ref:
        raise LookupError("unknown vehicle")
    prof = PROFILES[ref["profile"]]
    rows = _rows(db, run_id, vehicle_id=vehicle_id)
    health = [r.payload["payload"] for r in rows if r.event_type == "vehicle.health"]
    evs = [r.payload["payload"] for r in rows if r.event_type == "vehicle.ev"]
    drive = [r.payload["payload"] for r in rows if r.event_type == "driving.event"]
    temps = [h["engine_temp_c"] for h in health if h.get("engine_temp_c") is not None] or \
            [e["battery_temp_c"] for e in evs if e.get("battery_temp_c") is not None]
    rpm = [h["rpm"] for h in health if h.get("rpm")]
    faults = sorted({f for h in health for f in (h.get("fault_flags") or [])})
    warn = prof.get("engine_temp_warn_c") or prof.get("battery_temp_warn_c")
    over = [t for t in temps if t >= warn]
    misuse = [d for d in drive if d["kind"] == "overspeed"] + ([1] if rpm and max(rpm) > 4200 else [])
    if over and not misuse:
        verdict, conf = "defect-likely", "medium"
    elif misuse:
        verdict, conf = "usage-related — inspect", "low"
    else:
        verdict, conf = "no claim indicated", "high"
    return _seal({
        "packet": "oem.warranty_preassessment", "vehicle_id": vehicle_id, "plate": PLATES.get(vehicle_id),
        "profile": ref["profile"], "samples": len(temps), "max_temp_c": max(temps) if temps else None,
        "threshold_c": warn, "minutes_above_threshold": round(len(over) * 0.5, 1), "max_rpm": max(rpm) if rpm else None,
        "fault_codes": faults, "misuse_indicators": len(misuse), "verdict": verdict, "confidence": conf,
        "recommended_action": "Book cooling-system inspection; exclude from backup pool until reviewed"
        if verdict == "defect-likely" else "Monitor",
        "dealer_slot_request": {"window": "next off-shift (22:00–06:00)", "job": "coolant circuit + fan + engine-mount vibration",
                                "parts_hint": ["thermostat", "radiator fan relay"], "status": "draft (mock dealer API)"}
        if verdict == "defect-likely" else None,
        "disclaimer": "Pre-assessment from synthetic telemetry; not a certified diagnosis.",
    })


# ------------------------------------------------------------------ shipper ESG
def carbon(db: Session, run_id: str, trip_id: str) -> dict[str, Any]:
    """Per-consignment emissions (GLEC-style, well-to-wheel) vs a diesel comparator."""
    s = _trip(db, run_id, trip_id)
    ref = VEHICLES.get(s["vehicle_id"], {})
    km = 18.0 + (s.get("remaining_km", 18) - 18 if s.get("choice") else 0)
    if ref.get("type") == "ev":
        kwh = km * ref["kwh_per_km"]
        co2 = kwh * GRID_KG_PER_KWH
        basis = f"{kwh:.2f} kWh × {GRID_KG_PER_KWH} kgCO2e/kWh (India grid)"
    else:
        litres = km * DIESEL_L_PER_KM
        co2 = litres * DIESEL_KG_PER_L
        basis = f"{litres:.2f} L × {DIESEL_KG_PER_L} kgCO2e/L"
    diesel = km * DIESEL_L_PER_KM * DIESEL_KG_PER_L
    payload_t = 0.6
    return _seal({
        "packet": "shipper.carbon_ledger", "trip_id": trip_id, "delivery_id": s["delivery_id"], "vehicle_id": s["vehicle_id"],
        "distance_km": round(km, 1), "payload_tonnes": payload_t, "kgco2e": round(co2, 2), "basis": basis,
        "intensity_g_per_tkm": round(co2 * 1000 / (km * payload_t), 1),
        "diesel_comparator_kgco2e": round(diesel, 2), "avoided_kgco2e": round(diesel - co2, 2),
        "method": "GLEC Framework / ISO 14083-style WTW accounting with illustrative default factors",
    })


# ------------------------------------------------------------------ tax / compliance (India)
def ewaybill(db: Session, run_id: str, trip_id: str) -> dict[str, Any]:
    """Draft e-way bill Part-B vehicle update when a consignment changes vehicle."""
    s = _trip(db, run_id, trip_id)
    acts = db.scalars(select(Action).where(Action.run_id == run_id, Action.trip_id == trip_id,
                                           Action.candidate_id.like("reassign:%"))).all()
    if not acts:
        return {"status": "not_required", "message": "Consignment has not changed vehicle."}
    a = acts[-1]
    new_vid = a.candidate_id.split(":", 1)[1]
    return _seal({
        "packet": "gst.ewaybill_partB_update", "status": "draft — submit via the generator/transporter's GSP (mock)",
        "ewb_no": "SYN" + str(int(hashlib.sha1(s["delivery_id"].encode()).hexdigest(), 16) % 10**10).zfill(10), "delivery_id": s["delivery_id"],
        "vehicle_no": PLATES.get(new_vid), "previous_vehicle_no": PLATES.get("EV-07"),
        "from_place": "Mumbai", "from_state": 27, "reason_code": "2", "reason_rem": "Transhipment — dispatcher reassignment",
        "trans_mode": "1 (Road)", "trigger_action": a.request_id, "prepared_at": datetime.now(timezone.utc).isoformat(),
        "note": "Illustrative payload shape; FleetPulse never files with the real NIC portal.",
    })


# ------------------------------------------------------------------ end customer
MESSAGES = {
    "en": "Hi! Your {load} from FleetPulse Demo is running {late} minutes behind. New arrival: {eta}. Reply 1 to accept, 2 to pick another slot.",
    "hi": "नमस्ते! आपका {load} लगभग {late} मिनट देर से है। नया पहुँचने का समय: {eta}। स्वीकार करने के लिए 1, दूसरा समय चुनने के लिए 2 भेजें।",
    "mr": "नमस्कार! तुमची {load} डिलिव्हरी सुमारे {late} मिनिटे उशिरा आहे. नवीन वेळ: {eta}. मान्य असल्यास 1, दुसरी वेळ निवडण्यासाठी 2 पाठवा.",
}


def customer_message(db: Session, run_id: str, trip_id: str, lang: str = "en") -> dict[str, Any]:
    s = _trip(db, run_id, trip_id)
    eta = _t(s["eta"]).astimezone(timezone(timedelta(hours=5, minutes=30))).strftime("%H:%M")
    if s["lateness_min"] <= 0:
        return {"send": False, "reason": "On time — no proactive message needed.", "eta_ist": eta}
    text = MESSAGES.get(lang, MESSAGES["en"]).format(load=s.get("load", "order"), late=round(s["lateness_min"]), eta=eta)
    return {"send": True, "channel": "SMS/WhatsApp (mock)", "lang": lang, "text": text, "eta_ist": eta,
            "trigger": f"lateness {s['lateness_min']} min, R {s['risk']['R']}"}


# ------------------------------------------------------------------ charge-point operator
def cpo_request(db: Session, run_id: str, trip_id: str) -> dict[str, Any]:
    s = _trip(db, run_id, trip_id)
    opt = next((c for c in s.get("candidates", []) if c["candidate_id"].startswith("charge:") and c["feasible"]), None)
    if not opt:
        return {"status": "not_needed_or_infeasible"}
    sid = opt["candidate_id"].split(":", 1)[1]
    return _seal({"packet": "cpo.slot_request", "protocol": "OCPI-2.2.1-style ReserveNow (mock)", "station_id": sid,
                  "station": STATIONS[sid]["name"], "connector": STATIONS[sid]["connector"], "vehicle_id": s["vehicle_id"],
                  "requested_eta": opt["eta"], "expiry": s["valid_until"], "status": "proposed — awaiting dispatcher approval"})


# ------------------------------------------------------------------ city / municipal control room
def city_hazards(db: Session, run_id: str) -> dict[str, Any]:
    """Anonymised crowd-sensed hazard feed for a municipal control room: no vehicle IDs, only counts."""
    rows = db.scalars(select(Projection).where(Projection.run_id == run_id, Projection.kind == "hazard")).all()
    items = [{"hotspot_id": r.payload["hotspot_id"], "name": r.payload["name"], "status": r.payload["status"],
              "lat": r.payload["lat"], "lon": r.payload["lon"], "probe_count": r.payload["distinct_vehicles"],
              "mean_speed_kph": r.payload["mean_speed_kph"], "baseline_speed_kph": r.payload["baseline_speed_kph"],
              "rain_mm_h": r.payload["rain_mm_h"], "confidence": r.payload["confidence"], "since": r.payload["since"],
              "cleared_at": r.payload.get("cleared_at")} for r in rows]
    trips = db.scalars(select(Projection).where(Projection.run_id == run_id, Projection.kind == "trip")).all()
    affected = [t.payload["delivery_id"] for t in trips if t.payload.get("hazards_on_route")]
    return _seal({"packet": "city.waterlogging_feed", "format": "CAP-style alert (illustrative)", "hazards": items,
                  "fleet_deliveries_rerouting": len(affected),
                  "privacy": "Aggregated from anonymised fleet speed probes; no vehicle, driver or customer identifiers."})
