"""Application API (engineering spec p.21). Paths belong to the app, not the Condense management interface."""
from __future__ import annotations

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from fleetpulse_processor.reference import STATIONS, VEHICLES, ZONES

from .. import projector
from ..db import get_db
from ..hub import hub
from ..models import Action, Alert, EventLog, Projection, TripChange
from ..simulator import sim

router = APIRouter(prefix="/api")


def _run(r: str) -> str:
    return sim.run_id if r in ("current", "latest") else r


@router.get("/health")
def health():
    from ..config import settings
    kafka = None
    if settings.mode == "kafka":
        from ..kafka_bridge import bridge
        kafka = {"prefix": settings.kafka_prefix, **bridge.stats}
    from ..pipeline_status import status
    if settings.sim_autostart:
        sim.ensure_running()  # watchdog: a dead simulator loop is restarted on the next health poll
    return {"sim_errors": sim.errors[-5:], "live": True, "ready": True, "sim": sim.status(), "ws_clients": len(hub.clients), "kafka": kafka,
            "pipeline": status()}


@router.get("/pipeline/live")
def pipeline_live():
    """Latest transform-reported stage metrics, per-topic end offsets and consumer-group lag (read-only)."""
    from ..pipeline_status import live
    return live()


_ml_cache: dict[tuple, dict] = {}


def _ml(state: dict) -> dict | None:
    """Learned second opinion beside the rules; never replaces them. Cached per (run, trip, state version)."""
    from ..ml import models
    key = (sim.run_id, state.get("trip_id"), state.get("state_version"))
    if key in _ml_cache:
        return _ml_cache[key]
    try:
        if len(_ml_cache) > 4000:
            _ml_cache.clear()
        _ml_cache[key] = models.predict(state, models.context_from(sim.processor, state))
        return _ml_cache[key]
    except Exception as e:  # model unavailable must not break the dispatcher view
        return {"error": type(e).__name__}


@router.get("/ml/metrics")
def ml_metrics():
    import json
    from ..ml import models
    return json.loads(models.METRICS.read_text()) if models.METRICS.exists() else {}


@router.get("/runs/{r}/fleet")
def fleet(r: str, db: Session = Depends(get_db)):
    run = _run(r)
    trips = [p.payload for p in db.scalars(select(Projection).where(Projection.run_id == run, Projection.kind == "trip"))]
    alerts = db.scalars(select(Alert).where(Alert.run_id == run, Alert.status == "open")).all()
    vehicles = []
    for vid, ref in VEHICLES.items():
        st = sim.processor.vehicles.get(vid, {})
        gps, ev, h = st.get("gps") or {}, st.get("ev") or {}, st.get("health") or {}
        vehicles.append({"vehicle_id": vid, **{k: ref[k] for k in ("type", "model")}, "hub": ref.get("hub"), "length_m": ref.get("length_m"),
                         "lat": gps.get("lat", ref["home"][0]), "lon": gps.get("lon", ref["home"][1]),
                         "speed_kph": gps.get("speed_kph", 0), "soc_pct": ev.get("soc_pct"),
                         "battery_temp_c": ev.get("battery_temp_c"), "engine_temp_c": h.get("engine_temp_c"),
                         "fault_flags": h.get("fault_flags", []),
                         "trip_id": next((t["trip_id"] for t in trips if t["vehicle_id"] == vid), None)})
    for t in trips:
        t["ml"] = _ml(t)
    return {"run_id": run, "as_of": sim.status()["clock_utc"], "cursor": hub.cursor, "sim": sim.status(),
            "trips": sorted(trips, key=lambda t: -t["risk"]["R"]), "vehicles": vehicles,
            "open_cases": [{"alert_id": a.alert_id, "trip_id": a.trip_id, "severity": a.severity, "score": a.score,
                            "opened_at": a.opened_at, **a.payload} for a in alerts],
            "zones": {z: {**ZONES[z], **(sim.processor.zones.get(z) or {})} for z in ZONES},
            "stations": {k: {**STATIONS[k], **(sim.processor.stations.get(k) or {})} for k in STATIONS},
            "roads": sim.processor.roads}


@router.get("/runs/{r}/trips/{trip_id}")
def trip(r: str, trip_id: str, db: Session = Depends(get_db)):
    run = _run(r)
    row = db.scalar(select(Projection).where(Projection.run_id == run, Projection.kind == "trip",
                                             Projection.entity_id == trip_id))
    if not row:
        raise HTTPException(404, "trip not found in this run")
    ml = _ml(row.payload)
    actions = db.scalars(select(Action).where(Action.run_id == run, Action.trip_id == trip_id)
                         .order_by(desc(Action.created_at))).all()
    alerts = db.scalars(select(Alert).where(Alert.run_id == run, Alert.trip_id == trip_id)).all()
    return {**row.payload, "ml": ml, "actions": [_action_dict(a) for a in actions],
            "alerts": [{"alert_id": a.alert_id, "status": a.status, "severity": a.severity, "score": a.score,
                        "opened_at": a.opened_at, "updated_at": a.updated_at} for a in alerts]}


@router.get("/runs/{r}/trips/{trip_id}/timeline")
def timeline(r: str, trip_id: str, limit: int = Query(200, le=1000), db: Session = Depends(get_db)):
    """Evidence timeline: inputs that touched this trip plus derived alerts, oldest first."""
    run = _run(r)
    row = db.scalar(select(Projection).where(Projection.run_id == run, Projection.kind == "trip",
                                             Projection.entity_id == trip_id))
    vid = row.payload["vehicle_id"] if row else None
    q = select(EventLog).where(EventLog.run_id == run).where(
        (EventLog.trip_id == trip_id) | (EventLog.vehicle_id == vid) |
        EventLog.event_type.in_(["road.status", "zone.status", "charger.status"])
    ).where(EventLog.topic != "state.v1").order_by(EventLog.event_time).limit(limit)
    return [{"event_id": e.event_id, "topic": e.topic, "event_type": e.event_type, "entity_id": e.entity_id,
             "event_time": e.event_time, "trace_id": e.trace_id, "payload": e.payload.get("payload", e.payload)}
            for e in db.scalars(q)]


@router.get("/runs/{r}/events")
def events(r: str, topic: str | None = None, limit: int = Query(100, le=1000), db: Session = Depends(get_db)):
    q = select(EventLog).where(EventLog.run_id == _run(r))
    if topic:
        q = q.where(EventLog.topic == topic)
    rows = db.scalars(q.order_by(desc(EventLog.id)).limit(limit))
    return [{"event_id": e.event_id, "topic": e.topic, "event_type": e.event_type, "entity_id": e.entity_id,
             "event_time": e.event_time, "payload": e.payload} for e in rows]


@router.get("/runs/{r}/events/{event_id}")
def event_detail(r: str, event_id: str, db: Session = Depends(get_db)):
    """One event as it entered the pipeline, plus the derived outputs that cite it (X-Ray inspector)."""
    run = _run(r)
    e = db.scalar(select(EventLog).where(EventLog.run_id == run, EventLog.event_id == event_id))
    if not e:
        e = db.scalar(select(EventLog).where(EventLog.event_id == event_id).order_by(desc(EventLog.id)).limit(1))
    if not e:
        raise HTTPException(404, "event not in the event log")
    recent = db.scalars(select(EventLog).where(EventLog.run_id == e.run_id, EventLog.topic.in_(("state.v1", "alerts.v1")),
                                               EventLog.id > e.id).order_by(EventLog.id).limit(600))
    derived = [d for d in recent if event_id in ((d.payload or {}).get("parent_event_ids") or [])][:5]
    row = lambda x: {"event_id": x.event_id, "topic": x.topic, "event_type": x.event_type, "event_time": x.event_time,
                     "run_id": x.run_id, "payload": x.payload}
    return {"event": row(e), "derived": [row(d) for d in derived]}


@router.get("/trace/{trace_id}")
def trace(trace_id: str, db: Session = Depends(get_db)):
    """Follow one input through the pipeline: raw event → derived state/alert that cites it."""
    raw = db.scalar(select(EventLog).where(EventLog.trace_id == trace_id, EventLog.topic.like("raw.%")))
    derived = db.scalars(select(EventLog).where(EventLog.trace_id == trace_id, EventLog.topic.not_like("raw.%"))).all()
    return {"input": raw.payload if raw else None, "outputs": [d.payload for d in derived]}


@router.get("/metrics")
def metrics():
    return {"processor": sim.processor.counters, "topics": projector.stats["by_topic"], "sim": sim.status(),
            "ws_clients": len(hub.clients), "cursor": hub.cursor}


# ------------------------------------------------------------------ commands
class ActionIn(BaseModel):
    request_id: str = Field(default_factory=lambda: uuid.uuid4().hex)
    trip_id: str
    action_type: Literal["accept", "reject", "acknowledge"] = "accept"
    candidate_id: str | None = None
    expected_version: int | None = None
    actor_alias: str = "dispatcher-1"
    note: str | None = Field(default=None, max_length=500)


def _action_dict(a: Action) -> dict:
    return {"request_id": a.request_id, "trip_id": a.trip_id, "action_type": a.action_type,
            "candidate_id": a.candidate_id, "expected_version": a.expected_version, "actor_alias": a.actor_alias,
            "note": a.note, "status": a.status, "created_at": a.created_at.isoformat()}


@router.post("/runs/{r}/actions", status_code=202)
async def post_action(r: str, body: ActionIn, db: Session = Depends(get_db)):
    run = _run(r)
    prior = db.scalar(select(Action).where(Action.request_id == body.request_id))
    if prior:
        return _action_dict(prior)  # identical retry returns the prior outcome
    row = db.scalar(select(Projection).where(Projection.run_id == run, Projection.kind == "trip",
                                             Projection.entity_id == body.trip_id))
    if not row:
        raise HTTPException(404, "trip not found")
    if body.expected_version is not None and body.expected_version != row.version:
        raise HTTPException(409, {"reason": "STALE_STATE", "current_version": row.version,
                                  "message": "Evidence changed — refresh the comparison and choose again."})
    if body.action_type == "accept":
        cand = next((c for c in row.payload.get("candidates", []) if c["candidate_id"] == body.candidate_id), None)
        if not cand:
            raise HTTPException(422, "candidate not offered for this trip version")
        if not cand["feasible"]:
            raise HTTPException(422, {"reason": "INFEASIBLE", "failed": cand["rejected_reasons"]})
    a = Action(run_id=run, request_id=body.request_id, trip_id=body.trip_id, action_type=body.action_type,
               candidate_id=body.candidate_id, expected_version=body.expected_version, actor_alias=body.actor_alias,
               note=body.note, status="accepted")
    db.add(a)
    db.commit()
    sim.inject({"schema_version": "1.0", "event_id": f"ACT-{body.request_id[:12]}", "event_type": "action.review",
                "source": "fleetpulse-app", "entity_id": body.trip_id, "trip_id": body.trip_id,
                "vehicle_id": row.payload["vehicle_id"], "trace_id": f"ACT-{body.request_id[:12]}",
                "payload": {"request_id": body.request_id, "case_id": body.trip_id, "candidate_id": body.candidate_id,
                            "action": body.action_type, "expected_version": row.version,
                            "actor_alias": body.actor_alias}})
    from .. import ledger
    from ..features.impact import outcome_of
    ledger.append(run, "dispatcher.action", body.trip_id, {"request_id": body.request_id, "candidate_id": body.candidate_id,
                                                        "expected_version": row.version, "decision": body.action_type,
                                                        "outcome": outcome_of(row.payload, body.candidate_id) if body.action_type == "accept" else None},
                  actor=body.actor_alias)
    await hub.publish("action", _action_dict(a))
    return _action_dict(a)


class SimIn(BaseModel):
    op: Literal["pause", "resume", "reset", "speed", "malformed", "baseline"]
    value: float | None = None


@router.post("/sim")
async def sim_control(body: SimIn):
    if body.op == "pause":
        sim.paused = True
    elif body.op == "resume":
        sim.paused = False
    elif body.op in ("reset", "baseline"):
        sim.reset(disruption=body.op == "reset")
        sim.ensure_running()
    elif body.op == "speed" and body.value:
        sim.speed = max(0.5, min(30.0, body.value))
    elif body.op == "malformed":
        sim.inject_malformed()
    await hub.publish("sim", sim.status())
    return sim.status()


@router.websocket("/ws/changes")
async def changes(ws: WebSocket, after: int | None = None):
    await hub.connect(ws, after)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        hub.disconnect(ws)


@router.get("/runs/{r}/trips/{trip_id}/lineage")
def lineage(r: str, trip_id: str, db: Session = Depends(get_db)):
    """Input → stage → output lineage for the current trip state (from parent_event_ids)."""
    run = _run(r)
    row = db.scalar(select(Projection).where(Projection.run_id == run, Projection.kind == "trip",
                                             Projection.entity_id == trip_id))
    if not row:
        raise HTTPException(404, "trip not found")
    parents = row.payload.get("parent_event_ids", [])
    inputs = db.scalars(select(EventLog).where(EventLog.run_id == run, EventLog.event_id.in_(parents))).all()
    stage_of = {"vehicle": "D · window/correlate", "driving": "D · window/correlate", "delivery": "C · enrich",
                "action": "C · enrich", "road": "D · window/correlate", "zone": "D · window/correlate",
                "charger": "E · constrain", "weather": "D · window/correlate"}
    nodes = [{"id": e.event_id, "kind": "input", "topic": e.topic, "event_type": e.event_type, "entity_id": e.entity_id,
              "event_time": e.event_time, "stage": stage_of.get(e.event_type.split(".")[0], "C · enrich"),
              "payload": e.payload.get("payload")} for e in sorted(inputs, key=lambda x: x.event_time)]
    out_id = row.payload.get("event_id")
    alerts = db.scalars(select(EventLog).where(EventLog.run_id == run, EventLog.topic == "alerts.v1",
                                               EventLog.trip_id == trip_id)).all()
    return {"trip_id": trip_id, "state_version": row.version, "output": {"id": out_id, "topic": "state.v1",
            "event_type": "trip.state", "R": row.payload["risk"]["R"], "reason_codes": row.payload["reason_codes"],
            "rule_version": row.payload["model_or_rule_version"]},
            "inputs": nodes, "alerts": [{"id": a.event_id, "event_type": a.event_type, "event_time": a.event_time} for a in alerts],
            "stages": ["A · ingest", "B · validate/normalize", "C · enrich", "D · window/correlate", "E · risk/constrain", "F · route"]}


@router.get("/runs/{r}/trips/{trip_id}/changes")
def changes_log(r: str, trip_id: str, limit: int = Query(20, le=200), db: Session = Depends(get_db)):
    """Explained state changes, newest first ("why did it change?")."""
    rows = db.scalars(select(TripChange).where(TripChange.run_id == _run(r), TripChange.trip_id == trip_id)
                      .order_by(desc(TripChange.id)).limit(limit))
    return [c.payload for c in rows]


@router.get("/ledger")
def ledger_entries(limit: int = Query(100, le=500), all_runs: bool = False):
    from .. import ledger
    return ledger.entries(None if all_runs else sim.run_id, limit)


@router.get("/ledger/verify")
def ledger_verify():
    """Recompute the whole hash chain; any edited or deleted entry breaks it."""
    from .. import ledger
    return ledger.verify()
