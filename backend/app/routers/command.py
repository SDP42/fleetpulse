"""Command Center: one inbox of every open issue across delivery, automation, health, energy, city, welfare and data.

Each issue carries its evidence, a location for the map and the concrete actions that resolve it. Actions point at the
existing domain endpoints (so the same guards, version checks and audit trail apply); acknowledge / snooze / escalate are
handled here and every resolution is published to Kafka `workflow.v1`, so other consumers see what the supervisor did.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel

from fleetpulse_processor.reference import VEHICLES, ZONES

from .. import ledger
from ..automation import engine as automation
from ..db import SessionLocal
from ..features import maintenance
from ..hub import hub
from ..kafka_bridge import emit
from ..simulator import sim
from . import ai as ai_router
from . import api as api_router

router = APIRouter(prefix="/api/command")

SEV_RANK = {"urgent": 0, "high": 1, "monitor": 2, "info": 3}
# issue id -> {"state": ack|snoozed|escalated, "by", "at", "until"}; scoped per run so a fresh run starts clean
_handled: dict[str, dict[str, dict[str, Any]]] = {}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _pos(vid: str | None) -> tuple[float | None, float | None]:
    if not vid or vid not in VEHICLES:
        return None, None
    g = (sim.processor.vehicles.get(vid, {}) or {}).get("gps") or {}
    home = VEHICLES[vid]["home"]
    return g.get("lat", home[0]), g.get("lon", home[1])


def _issue(id: str, domain: str, severity: str, title: str, detail: str, *, vehicle_id: str | None = None,
           trip_id: str | None = None, lat: float | None = None, lon: float | None = None, why: list[str] | None = None,
           actions: list[dict] | None = None, opened_at: str | None = None, source: str = "", persona: str = "/ops") -> dict:
    if lat is None and vehicle_id:
        lat, lon = _pos(vehicle_id)
    return {"id": id, "domain": domain, "severity": severity, "title": title, "detail": detail, "vehicle_id": vehicle_id,
            "trip_id": trip_id, "lat": lat, "lon": lon, "why": why or [], "actions": actions or [], "opened_at": opened_at,
            "source": source, "persona": persona}


def _act(label: str, method: str, path: str, body: dict | None = None, primary: bool = False, confirm: str | None = None) -> dict:
    return {"label": label, "method": method, "path": path, "body": body or {}, "primary": primary, "confirm": confirm}


def collect() -> list[dict]:
    out: list[dict] = []
    with SessionLocal() as db:
        fleet = api_router.fleet("current", db)
        prog = maintenance.prognosis(db, sim.run_id)
    trips = {t["trip_id"]: t for t in fleet["trips"]}

    # 1 — delivery cases opened by the stream processor (alerts.v1)
    for c in fleet["open_cases"]:
        t = trips.get(c["trip_id"], {})
        top = c.get("top_candidate") or {}
        acts = []
        if top.get("feasible"):
            acts.append(_act(f"Approve: {top['label']}", "POST", "/api/runs/current/actions",
                             {"trip_id": c["trip_id"], "candidate_id": top["candidate_id"],
                              "expected_version": t.get("state_version"), "action_type": "accept"}, primary=True))
        late = c.get("lateness_min") or 0
        out.append(_issue(f"case:{c['alert_id']}", "delivery", "urgent" if c["severity"] == "critical" or (c.get("score") or 0) >= 80 else c["severity"],
                          f"{t.get('delivery_id', c['trip_id'])} at risk · {'+' if late > 0 else ''}{late:.0f} min",
                          f"{t.get('customer', '')} — risk {c.get('score', 0):.0f}/100",
                          vehicle_id=t.get("vehicle_id"), trip_id=c["trip_id"], why=c.get("reason_codes", []),
                          actions=acts, opened_at=c.get("opened_at"), source="alerts.v1"))

    # 2 — automations waiting for a human, or still undoable
    for a in automation.list_runs(sim.run_id):
        if a["status"] == "pending_approval":
            out.append(_issue(f"auto:{a['id']}", "automation", "high", a["title"], a["summary"],
                              trip_id=a["payload"].get("trip_id"), vehicle_id=a["payload"].get("from_vehicle"),
                              why=[a["why_tier"], *[f"escalated: {e}" for e in a.get("escalated_by", [])]],
                              actions=[_act("Approve", "POST", f"/api/automation/runs/{a['id']}", {"decision": "approve", "actor_alias": "supervisor-1"}, True),
                                       _act("Reject", "POST", f"/api/automation/runs/{a['id']}", {"decision": "reject", "actor_alias": "supervisor-1"})],
                              opened_at=a["created_at"], source="workflow.v1"))
        elif a["status"] == "undo_window":
            out.append(_issue(f"auto:{a['id']}", "automation", "info", f"Auto-executed: {a['title']}", a["summary"],
                              trip_id=a["payload"].get("trip_id"), why=[a["why_tier"]],
                              actions=[_act("Undo", "POST", f"/api/automation/runs/{a['id']}", {"decision": "undo", "actor_alias": "supervisor-1"})],
                              opened_at=a["created_at"], source="workflow.v1"))

    # 3 — vehicle health: trend prognosis + isolation-forest anomaly, fused per vehicle
    anomalies = {x["vehicle_id"]: x for x in ai_router.anomalies()}
    for p in prog:
        vid, temp, an = p["vehicle_id"], p.get("temperature") or {}, anomalies.get(p["vehicle_id"], {})
        ttc = temp.get("minutes_to_critical")
        now_pull = p.get("recommended_action") == "pull from service now"
        strong = an.get("flagged") and (an.get("anomaly_score", 0) >= 0.6 or (ttc is not None and ttc < 30))
        if not (now_pull or strong):  # a mild model flag with no trend toward a threshold is not worth a human's time
            continue
        why = []
        if temp and temp.get("current") is not None:
            why.append(f"{temp['signal']} {temp['current']:.0f} (warn {temp['warn']}, crit {temp['crit']}), +{temp['slope_per_min']:.1f}/min")
        vib = p.get("vibration") or {}
        if vib.get("current") is not None:  # a trend with < 4 samples reports "insufficient data" and no value
            why.append(f"vibration {vib['current']:.2f} g rising")
        if an.get("flagged"):
            why.append(f"anomaly score {an['anomaly_score']:.2f} ({an['model']})")
        out.append(_issue(f"health:{vid}", "health", "urgent" if now_pull else "monitor",
                          f"{vid} {'pull from service' if now_pull else 'abnormal readings'}",
                          f"critical in ~{ttc:.1f} min at current trend" if ttc is not None else p.get("recommended_action", ""),
                          vehicle_id=vid, why=why, source="raw.vehicle.v1 → ml.v1", persona="/fleet",
                          actions=[_act("Download FNOL draft", "GET", f"/api/runs/current/vehicles/{vid}/fnol")]))

    # 4 — energy: reserve below threshold on an active trip
    for t in fleet["trips"]:
        soc, arr, res = t.get("soc_pct"), t.get("arrival_soc_pct"), t.get("reserve_pct") or 10
        if t.get("vehicle_type") == "ev" and arr is not None and arr < res + 5:
            out.append(_issue(f"energy:{t['vehicle_id']}", "energy", "high" if arr < res else "monitor",
                              f"{t['vehicle_id']} arrives with {arr:.0f}% battery",
                              f"now {soc:.0f}%, reserve floor {res:.0f}% — plan a top-up", vehicle_id=t["vehicle_id"],
                              trip_id=t["trip_id"], why=["LOW_RESERVE"], source="raw.vehicle.v1", persona="/energy",
                              actions=[_act("Nearest public chargers", "GET", f"/api/runs/current/vehicles/{t['vehicle_id']}/public-chargers")]))

    # 5 — city: road flooding inferred from crawling probes + rain
    for hid, h in sim.processor.hazards.active.items():
        out.append(_issue(f"city:{hid}", "city", "high", f"Flooding likely: {h.get('name', hid)}",
                          f"{h.get('distinct_vehicles', '?')} vans crawling at {h.get('mean_speed_kph', '?')} km/h (normal {h.get('baseline_speed_kph', '?')}) · confidence {round(h.get('confidence', 0) * 100)}%",
                          lat=h.get("lat"), lon=h.get("lon"), why=["HAZARD_FLOOD", f"rain {h.get('rain_mm_h', sim.processor.hazards.rain_mm_h)} mm/h", f"evidence {len(h.get('evidence_event_ids', []))} events"], opened_at=h.get("since"),
                          source="raw.vehicle.v1 + raw.context.v1", persona="/city"))

    # 6 — driver welfare from REAL live weather + air quality (Open-Meteo, raw.context.v1)
    wx = (getattr(sim.processor, "context", {}) or {}).get("weather") or {}
    feels, aqi = wx.get("apparent_c"), wx.get("us_aqi")
    if (feels is not None and feels >= 36) or (aqi is not None and aqi >= 150):
        sev = "high" if (feels or 0) >= 40 or (aqi or 0) >= 200 else "monitor"
        out.append(_issue("welfare:mumbai", "safety", sev, "Driver welfare: heat / air quality",
                          f"feels like {feels}°C · US AQI {aqi} · PM2.5 {wx.get('pm2_5')} µg/m³ (live)",
                          lat=19.0760, lon=72.8777, why=[w for w in (f"apparent {feels}°C" if feels else None, f"AQI {aqi}" if aqi else None) if w],
                          source=f"raw.context.v1 · {wx.get('source', 'open-meteo')}", persona="/safety",
                          actions=[_act("Broadcast hydration + mask advisory", "POST", "/api/command/broadcast",
                                        {"message": f"Heat/air advisory: feels {feels}°C, AQI {aqi}. Take a 10-min shaded break each hour; masks on.",
                                         "audience": "drivers"}, primary=True)]))

    # 7 — data trust: bay feed stale / provisional trips
    for t in fleet["trips"]:
        if t.get("missing_inputs") or t.get("freshness_status") not in (None, "fresh"):
            out.append(_issue(f"data:{t['trip_id']}", "data", "monitor", f"{t['delivery_id']} running on partial data",
                              f"missing {', '.join(t.get('missing_inputs') or []) or t.get('freshness_status')} — ETA is provisional",
                              vehicle_id=t["vehicle_id"], trip_id=t["trip_id"], why=["DATA_STALE"], source="processor freshness"))

    # 7b — Golden-Hour crash incidents from the pulse-city transform (emergency.incident)
    from ..models import EventLog
    from sqlalchemy import select as _sel
    with SessionLocal() as _s:
        _inc = _s.scalars(_sel(EventLog).where(EventLog.run_id == sim.run_id, EventLog.event_type == "emergency.incident")
                          .order_by(EventLog.id.desc()).limit(5)).all()
    for r in _inc:
        i = r.payload["payload"]
        g = i["golden_hour"]
        out.append(_issue(f"crash:{i['incident_id']}", "safety", "urgent", f"Crash: {i['vehicle_id']} ({i['severity']}, {i['g_peak']} g)",
                          f"Ambulance from {i['hospital']['name']} in ~{g['ambulance_eta_min']} min; at hospital in ~{g['to_hospital_min']} min "
                          f"({'within' if g['within_golden_hour'] else 'OUTSIDE'} the golden hour)",
                          vehicle_id=i["vehicle_id"], lat=i["lat"], lon=i["lon"],
                          why=["CRASH_DETECTED", "airbag deployed" if i.get("airbag") else f"impact {i['g_peak']} g", "FNOL sealed to insurer"],
                          opened_at=r.event_time, source="pulse-city → alerts.v1 + workflow.v1", persona="/city"))

    # 8 — field reports from drivers (voice or tap) that need a person, not just evidence
    SEV = {"accident": "urgent", "customer_absent": "high", "low_battery": "high", "running_late": "monitor",
           "vehicle_issue": "high", "road_blocked": "monitor", "bay_full": "monitor", "flooding": "high"}
    for e in ledger.entries(sim.run_id, 300):
        if e["kind"] != "driver.voice":
            continue
        p = e["payload"]
        trip = next((t for t in fleet["trips"] if t["vehicle_id"] == p["vehicle_id"]), None)
        acts = []
        if p["intent"] == "low_battery":
            lat, lon = _pos(p["vehicle_id"])
            acts.append(_act("Show free chargers", "GET", f"/api/runs/current/vehicles/{p['vehicle_id']}/public-chargers"))
        if p["intent"] == "customer_absent" and trip:
            acts.append(_act("Send customer a reschedule link", "POST", "/api/command/broadcast",
                             {"message": f"{trip['delivery_id']}: driver could not reach you — pick a new window via your tracking link.", "audience": "customers"}, True))
        out.append(_issue(f"voice:{e['seq']}", "field", SEV.get(p["intent"], "monitor"), f"{p['vehicle_id']}: {p['label']}",
                          f"“{p['transcript'][:140]}”", vehicle_id=p["vehicle_id"], trip_id=trip and trip["trip_id"],
                          why=[f"voice intent {p['intent']} ({p['confidence']:.0%})", *[f"heard: {m}" for m in p["matched"][:3]]],
                          actions=acts, opened_at=e["at"], source="driver voice → workflow.v1", persona="/driver"))

    handled = _handled.get(sim.run_id, {})
    now = _now()
    for i in out:
        h = handled.get(i["id"])
        if h and h["state"] == "snoozed" and h["until"] and h["until"] < now:
            handled.pop(i["id"], None)
            h = None
        i["handled"] = {k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in h.items()} if h else None
        i["actions"] += [_act("Acknowledge", "POST", f"/api/command/issues/{i['id']}", {"state": "ack"}),
                         _act("Snooze 10 min", "POST", f"/api/command/issues/{i['id']}", {"state": "snoozed"}),
                         _act("Escalate", "POST", f"/api/command/issues/{i['id']}", {"state": "escalated"})]
    out.sort(key=lambda i: (i["handled"] is not None, SEV_RANK.get(i["severity"], 9), i["domain"]))
    return out


@router.get("/issues")
def issues():
    try:
        items = collect()
    except Exception as e:  # never blank the supervisor's inbox: report the failing source instead
        import logging
        logging.getLogger("command").exception("issue collection failed")
        items = [_issue("system:collector", "data", "high", "An issue source failed to load",
                        f"{type(e).__name__}: {e}"[:200], why=["see backend log"], source="command collector")]
        items[0]["handled"] = None
    open_ = [i for i in items if not i["handled"]]
    by_domain: dict[str, int] = {}
    for i in open_:
        by_domain[i["domain"]] = by_domain.get(i["domain"], 0) + 1
    return {"run_id": sim.run_id, "clock_ist": sim.status()["clock_ist"], "open": len(open_),
            "urgent": sum(i["severity"] == "urgent" for i in open_), "by_domain": by_domain, "items": items}


class Handle(BaseModel):
    state: Literal["ack", "snoozed", "escalated", "reopen"]
    actor_alias: str = "supervisor-1"
    note: str | None = None


@router.post("/issues/{issue_id}")
async def handle(issue_id: str, body: Handle):
    run = _handled.setdefault(sim.run_id, {})
    from datetime import timedelta
    if body.state == "reopen":
        run.pop(issue_id, None)
    else:
        run[issue_id] = {"state": body.state, "by": body.actor_alias, "at": _now(), "note": body.note,
                         "until": _now() + timedelta(minutes=10) if body.state == "snoozed" else None}
    ev = {"event_type": f"command.{body.state}", "run_id": sim.run_id, "issue_id": issue_id, "actor": body.actor_alias,
          "note": body.note, "at": _now().isoformat()}
    emit("workflow.v1", issue_id, ev)
    ledger.append(sim.run_id, f"command.{body.state}", issue_id, ev, actor=body.actor_alias)
    await hub.publish("command", ev)
    return ev


class Broadcast(BaseModel):
    message: str
    audience: Literal["drivers", "customers", "ops"] = "drivers"
    actor_alias: str = "supervisor-1"


@router.post("/broadcast")
async def broadcast(body: Broadcast):
    ev = {"event_type": "command.broadcast", "run_id": sim.run_id, "audience": body.audience, "message": body.message,
          "actor": body.actor_alias, "at": _now().isoformat()}
    emit("workflow.v1", f"broadcast:{body.audience}", ev)
    ledger.append(sim.run_id, "command.broadcast", body.audience, ev, actor=body.actor_alias)
    await hub.publish("broadcast", ev)
    _handled.setdefault(sim.run_id, {})["welfare:mumbai"] = {"state": "ack", "by": body.actor_alias, "at": _now(), "note": "advisory sent", "until": None}
    return ev
