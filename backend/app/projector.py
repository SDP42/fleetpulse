"""Projection worker: persists processor/Condense outputs and fans them out to the browser.

Order per record (spec p.20): upsert event_log + projection in one transaction, then publish the change.
Event uniqueness suppresses duplicate effects on replay.
"""
from __future__ import annotations

from collections import deque
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from .db import SessionLocal
from .hub import hub
from .features.changes import explain
from .models import Alert, EventLog, Projection, TripChange

TOPIC_KIND = {"state.v1": "trip", "alerts.v1": "alert", "rejected.v1": "rejected"}

stats: dict[str, Any] = {"by_topic": {}, "last_event_time": None, "latency_ms": []}
quality: dict[str, Any] = {"process_ms": deque(maxlen=2000), "end_to_end_ms": deque(maxlen=2000), "feeds": {}}


def observe(event_type: str, event_time: str | None, process_ms: float, e2e_ms: float, clock) -> None:
    """Record per-event pipeline latency and feed freshness (scenario clock)."""
    quality["process_ms"].append(process_ms)
    quality["end_to_end_ms"].append(e2e_ms)
    f = quality["feeds"].setdefault(event_type, {"count": 0, "last_event_time": None})
    f["count"] += 1
    f["last_event_time"] = event_time


def _log(s, run_id: str, topic: str, ev: dict[str, Any]) -> bool:
    eid = ev.get("event_id") or f"{topic}:{ev.get('source_event_id')}:{ev.get('rejected_at')}"
    s.add(EventLog(run_id=run_id, event_id=eid, topic=topic, event_type=ev.get("event_type", "?"),
                   entity_id=ev.get("entity_id"), vehicle_id=ev.get("vehicle_id"), trip_id=ev.get("trip_id"),
                   trace_id=ev.get("trace_id"), event_time=ev.get("event_time") or ev.get("rejected_at") or "",
                   payload=ev))
    try:
        s.flush()
        return True
    except IntegrityError:
        s.rollback()
        return False


async def record_input(run_id: str, topic: str, ev: dict[str, Any]) -> None:
    with SessionLocal() as s:
        if _log(s, run_id, topic, ev):
            s.commit()
    stats["by_topic"][topic] = stats["by_topic"].get(topic, 0) + 1
    bt = stats.setdefault("by_type", {})
    et = str(ev.get("event_type") or "unknown")
    bt[et] = bt.get(et, 0) + 1
    stats["last_event_time"] = ev.get("event_time")
    await hub.publish("input", {"topic": topic, "event_type": ev["event_type"], "entity_id": ev.get("entity_id"),
                                "event_id": ev.get("event_id"), "event_time": ev.get("event_time"),
                                "payload": ev.get("payload")})


_ml_last: dict[str, float] = {}


def _ml_emit(run_id: str, trip: dict[str, Any]) -> None:
    """Score trip states with the ML models and publish to the ml topic — at most once per trip per 10 s
    (predictions barely move between consecutive telemetry ticks; scoring every tick starved the event loop)."""
    import time
    from .config import settings
    if settings.mode != "kafka":
        return
    k = f"{run_id}:{trip['trip_id']}"
    if time.time() - _ml_last.get(k, 0) < 10:
        return
    _ml_last[k] = time.time()
    try:
        from .kafka_bridge import emit
        from .ml import models
        from .simulator import sim
        pred = models.predict(trip, models.context_from(sim.processor, trip))
        emit("ml.v1", trip["trip_id"], {"event_type": "ml.trip_prediction", "run_id": run_id, "trip_id": trip["trip_id"],
                                        "state_version": trip["state_version"], **pred})
    except Exception:
        pass


pipeline: dict[str, Any] = {"latest": None, "by_runtime": {}, "received_at": {}}


async def _project_metrics(run_id: str, topic: str, ev: dict[str, Any]) -> None:
    """pipeline.metrics comes from the transform (stage counts, p95); keep the latest per runtime and stream it."""
    import time
    pl = ev.get("payload", {})
    rt, tf = pl.get("runtime", "?"), pl.get("transform", "fleetpulse-processor")
    if tf == "fleetpulse-processor":
        pipeline["latest"] = ev
        pipeline["by_runtime"][rt] = ev
        pipeline["received_at"][rt] = time.time()
    pipeline.setdefault("transforms", {})[f"{tf}@{rt}"] = {"event": ev, "at": time.time()}
    with SessionLocal() as s:
        if _log(s, run_id, topic, ev):
            s.commit()
    await hub.publish("pipeline", ev)


async def project(run_id: str, topic: str, ev: dict[str, Any], via: str = "in-process") -> None:
    from . import stream_ops  # downstream transforms (quality, notary) subscribe to these outputs
    await stream_ops.observe(run_id, topic, ev)
    if ev.get("event_type") == "pipeline.metrics":
        return await _project_metrics(run_id, topic, ev)
    if ev.get("event_type") in ("quality.scorecard", "quality.drift", "ledger.checkpoint"):  # fleetpulse-quality / -notary
        stats["by_topic"][topic] = stats["by_topic"].get(topic, 0) + 1
        with SessionLocal() as s:
            if not _log(s, run_id, topic, ev):
                return
            s.commit()
        stream_ops.record(ev, topic)
        await hub.publish({"quality.scorecard": "quality", "quality.drift": "drift", "ledger.checkpoint": "notary"}[ev["event_type"]],
                          {**ev["payload"], "event_id": ev.get("event_id"), "event_time": ev.get("event_time"), "topic": topic,
                           "event_type": ev["event_type"], "source": ev.get("source")})
        if ev["event_type"] == "quality.drift":
            from . import ledger
            ledger.append(run_id, "quality.drift", ev.get("entity_id") or "?", {k: ev["payload"].get(k) for k in ("kind", "error_code", "source_event_type")})
        return
    if str(ev.get("event_type", "")).startswith(("flood.", "security.", "welfare.", "emergency.")):  # pulse-city outputs
        stats["by_topic"][topic] = stats["by_topic"].get(topic, 0) + 1
        with SessionLocal() as s:
            if not _log(s, run_id, topic, ev):
                return
            s.commit()
        msg = {**ev["payload"], "event_type": ev["event_type"], "event_id": ev.get("event_id"), "event_time": ev.get("event_time"), "topic": topic}
        await hub.publish("cityalert", msg)
        from . import ledger
        ledger.append(run_id, ev["event_type"], ev.get("entity_id") or "?", {k: msg.get(k) for k in ("code", "hotspot_id", "vehicle_id", "exposure_index") if msg.get(k) is not None})
        return
    if ev.get("event_type") == "charger.truth":  # stage D trust flip from the fleet's own charging sessions
        stats["by_topic"][topic] = stats["by_topic"].get(topic, 0) + 1
        p = ev["payload"]
        with SessionLocal() as s:
            if not _log(s, run_id, topic, ev):
                return
            row = s.scalar(select(Projection).where(Projection.run_id == run_id, Projection.kind == "charger",
                                                    Projection.entity_id == p["station_id"]))
            if not row:
                row = Projection(run_id=run_id, kind="charger", entity_id=p["station_id"], version=0)
                s.add(row)
            row.version += 1
            row.as_of = ev.get("event_time")
            row.payload = {**p, "event_id": ev.get("event_id"), "parent_event_ids": ev.get("parent_event_ids")}
            s.commit()
        from . import ledger
        ledger.append(run_id, "charger.truth", p["station_id"], {k: p.get(k) for k in ("flip", "reliability_score", "ghost", "derated", "delivered_ratio")})
        await hub.publish("charger", {**p, "event_id": ev.get("event_id"), "event_time": ev.get("event_time")})
        return
    if ev.get("event_type") == "partner.request":  # stage F fan-out → the sandbox clone that owns this party
        stats["by_topic"][topic] = stats["by_topic"].get(topic, 0) + 1
        with SessionLocal() as s:
            if _log(s, run_id, topic, ev):
                s.commit()
        await hub.publish("partner", {**ev["payload"], "event_id": ev.get("event_id"), "topic": topic,
                                      "parent_event_ids": (ev.get("parent_event_ids") or [])[-3:], "event_type": "partner.request"})
        from . import clones
        return await clones.receive(run_id, ev, via)
    kind = TOPIC_KIND.get(topic, topic)
    change = None
    if str(ev.get("event_type", "")).startswith("city."):
        kind = "hazard"
    stats["by_topic"][topic] = stats["by_topic"].get(topic, 0) + 1
    with SessionLocal() as s:
        if not _log(s, run_id, topic, ev):
            return
        if kind == "trip":
            p = ev["payload"]
            row = s.scalar(select(Projection).where(Projection.run_id == run_id, Projection.kind == "trip",
                                                    Projection.entity_id == ev["trip_id"]))
            if row and row.version >= p["state_version"]:
                s.commit()
                return  # never overwrite newer state with an older version
            prev = dict(row.payload) if row else None
            if not row:
                row = Projection(run_id=run_id, kind="trip", entity_id=ev["trip_id"])
                s.add(row)
            row.version, row.as_of, row.payload = p["state_version"], ev["event_time"], {**p, "event_id": ev["event_id"],
                                                                                          "parent_event_ids": ev["parent_event_ids"]}
            change = explain(prev, row.payload)
            if change:
                s.add(TripChange(run_id=run_id, trip_id=ev["trip_id"], to_version=p["state_version"], at=change["at"],
                                 sentence=change["sentence"][:600], payload=change))
        elif kind == "hazard":
            p = ev["payload"]
            row = s.scalar(select(Projection).where(Projection.run_id == run_id, Projection.kind == "hazard",
                                                    Projection.entity_id == p["hotspot_id"]))
            if not row:
                row = Projection(run_id=run_id, kind="hazard", entity_id=p["hotspot_id"], version=0)
                s.add(row)
            row.version += 1
            row.as_of = ev["event_time"]
            row.payload = {**p, "status": "cleared" if ev["event_type"] == "city.hazard_cleared" else "open",
                           "event_id": ev["event_id"]}
        elif kind == "alert":
            p = ev["payload"]
            row = s.scalar(select(Alert).where(Alert.run_id == run_id, Alert.alert_id == p["alert_id"]))
            if not row:
                row = Alert(run_id=run_id, alert_id=p["alert_id"], trip_id=ev["trip_id"], opened_at=ev["event_time"])
                s.add(row)
            row.status = p["lifecycle_status"]
            row.severity = p.get("severity") or row.severity or p.get("band", "high")
            row.score, row.updated_at, row.payload = p["score"], ev["event_time"], {**p, "event_type": ev["event_type"]}
        s.commit()
    out = ev["payload"] if kind in ("trip", "alert", "hazard") else ev
    msg = {**out, "event_type": ev.get("event_type"), "trip_id": ev.get("trip_id"), "event_time": ev.get("event_time"),
           "event_id": ev.get("event_id"), "parent_event_ids": (ev.get("parent_event_ids") or [])[-3:], "topic": topic}
    await hub.publish(kind, msg)
    if kind in ("alert", "hazard"):
        from . import ledger
        ledger.append(run_id, ev["event_type"], ev.get("trip_id") or out.get("hotspot_id") or "?",
                      {k: out.get(k) for k in ("alert_id", "score", "reason_codes", "lateness_min", "hotspot_id",
                                               "confidence", "distinct_vehicles") if out.get(k) is not None})
    if kind == "trip":
        _ml_emit(run_id, out)
    if kind == "trip" and change:
        await hub.publish("change", change)
    from .automation import engine as automation  # local import: automation reads projections
    await automation.handle(run_id, kind, msg)
