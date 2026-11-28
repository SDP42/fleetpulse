"""SLA dispute evidence pack.

Shippers and carriers argue about late-delivery penalties using phone calls and screenshots. FleetPulse
already holds the time-ordered evidence, so it can attribute each delay minute to a cause and a
responsible party, cite the exact events, and seal the pack with a content hash.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from fleetpulse_processor.reference import PLAN_SPEED_KPH, SEGMENTS, ZONES

from ..models import Action, Alert, EventLog, Projection

PARTY = {
    "road": ("External — road network", "Congestion outside carrier control; usually force-majeure under urban SLAs."),
    "bay": ("Consignee site", "Loading bay at the receiving site was occupied at planned arrival."),
    "energy": ("Carrier", "Vehicle energy planning — charging stop or handoff required by carrier."),
    "health": ("Carrier", "Vehicle condition required maintenance review."),
    "handoff": ("Carrier (mitigation)", "Time spent executing the dispatcher's recovery action."),
}


def _cite(rows: list[EventLog], et: str, pred=lambda p: True, n: int = 3) -> list[dict]:
    out = []
    for r in rows:
        p = r.payload.get("payload", {})
        if r.event_type == et and pred(p):
            out.append({"event_id": r.event_id, "event_time": r.event_time, "topic": r.topic, "summary": p})
    # first, a middle and the last observation give a defensible span
    if len(out) > n:
        out = [out[0], out[len(out) // 2], out[-1]]
    return out


def build_pack(db: Session, run_id: str, trip_id: str) -> dict[str, Any]:
    proj = db.scalar(select(Projection).where(Projection.run_id == run_id, Projection.kind == "trip",
                                              Projection.entity_id == trip_id))
    if not proj:
        raise LookupError("trip not found")
    s = proj.payload
    rows = list(db.scalars(select(EventLog).where(EventLog.run_id == run_id, EventLog.topic.like("raw.%"))
                           .order_by(EventLog.event_time)))
    bd = s["breakdown_min"]
    free_flow = s["remaining_km"] / PLAN_SPEED_KPH * 60
    road_delay = max(0.0, bd["travel"] - free_flow)
    lines = []
    if road_delay >= 0.5:
        segs = list(s.get("congestion_detail") or {})
        lines.append({"cause": "road", "minutes": round(road_delay, 1),
                      "detail": f"Travel {bd['travel']:.0f} min vs {free_flow:.0f} min free-flow on "
                                f"{', '.join(SEGMENTS.get(x, {}).get('name', x) for x in segs) or 'route'}",
                      "evidence": _cite(rows, "road.status", lambda p: p.get("mean_speed_kph", 99) < 0.6 * p.get("baseline_speed_kph", 1))})
    if bd.get("bay_wait"):
        z = s["zone_id"]
        lines.append({"cause": "bay", "minutes": float(bd["bay_wait"]),
                      "detail": f"{ZONES.get(z, {}).get('name', z)} occupied at planned arrival",
                      "evidence": _cite(rows, "zone.status", lambda p: p.get("zone_id") == z and p.get("occupied", 0) >= p.get("capacity", 1))})
    if bd.get("charge_stop"):
        lines.append({"cause": "energy", "minutes": float(bd["charge_stop"]), "detail": "Charging stop inserted to keep reserve",
                      "evidence": _cite(rows, "vehicle.ev", lambda p: True)})
    if bd.get("handoff"):
        lines.append({"cause": "handoff", "minutes": float(bd["handoff"]), "detail": "Vehicle handoff executed",
                      "evidence": []})
    if "LOW_RESERVE" in s["reason_codes"] and not bd.get("charge_stop"):
        lines.append({"cause": "energy", "minutes": 0.0, "detail": "Arrival charge projected below reserve (risk, no delay yet)",
                      "evidence": _cite(rows, "vehicle.ev", lambda p: True)})
    if any(r.startswith(("TEMP", "FAULT", "VIBRATION")) for r in s["reason_codes"]):
        lines.append({"cause": "health", "minutes": 0.0, "detail": "Vehicle health flag raised during trip",
                      "evidence": _cite(rows, "vehicle.ev", lambda p: (p.get("battery_temp_c") or 0) >= 45)})
    for ln in lines:
        ln["party"], ln["rationale"] = PARTY[ln["cause"]]
    total = sum(ln["minutes"] for ln in lines) or 1.0
    by_party: dict[str, float] = {}
    for ln in lines:
        by_party[ln["party"]] = by_party.get(ln["party"], 0) + ln["minutes"]
    late = s["lateness_min"]
    carrier_share = sum(v for k, v in by_party.items() if k.startswith("Carrier") and "mitigation" not in k) / total
    actions = db.scalars(select(Action).where(Action.run_id == run_id, Action.trip_id == trip_id)).all()
    alerts = db.scalars(select(Alert).where(Alert.run_id == run_id, Alert.trip_id == trip_id)).all()
    pack = {
        "pack_type": "sla-dispute-evidence", "version": "1.0",
        "generated_at": datetime.now(timezone.utc).isoformat(), "run_id": run_id,
        "trip_id": trip_id, "delivery_id": s["delivery_id"], "customer": s.get("customer"), "vehicle_id": s["vehicle_id"],
        "promise": s["deadline"], "projected_completion": s["eta"], "lateness_min": late,
        "delay_attribution": lines,
        "by_party_min": {k: round(v, 1) for k, v in by_party.items()},
        "penalty_recommendation": (
            "No penalty — delivery projected on time." if late <= 0 else
            f"Carrier-attributable share {carrier_share:.0%}. Suggest penalty on {late * carrier_share:.1f} of {late:.1f} late minutes; "
            "remaining minutes are external or consignee-site causes."),
        "dispatcher_actions": [{"request_id": a.request_id, "candidate_id": a.candidate_id, "status": a.status,
                                "at": a.created_at.isoformat(), "actor": a.actor_alias} for a in actions],
        "alerts": [{"alert_id": a.alert_id, "opened_at": a.opened_at, "status": a.status, "score": a.score} for a in alerts],
        "rule_version": s["model_or_rule_version"], "config_version": s["config_version"],
        "data_notice": "All events synthetic (Configure 2026 sandbox). Timestamps UTC; derived from Condense pipeline outputs.",
    }
    body = json.dumps(pack, sort_keys=True, default=str).encode()
    pack["integrity"] = {"algorithm": "sha256", "digest": hashlib.sha256(body).hexdigest(),
                         "covers": "all fields except integrity, canonical JSON (sorted keys)"}
    return pack
