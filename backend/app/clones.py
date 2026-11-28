"""Sandbox City — fictional partner companies that live around the fleet (v2, P0-4).

Each clone is a separate consumer of the transform's `partner.request` fan-out (workflow.v1):
  * in kafka mode: its own consumer group `<prefix>clone-<name>-v1`, filtering its `party`
  * in local / failover mode: the projector hands it the same records (labelled `via: in-process`)
It keeps a small board (`clone_item`) and replies with `partner.<party>.<verb>` events injected into raw.ops.v1, so the
reply passes through the transform again and changes the decision there. The backend decides nothing: who hears what
is decided in stage F, what a reply means is decided in stage E. Brands are fictional; everything is synthetic.
"""
from __future__ import annotations

import asyncio
import json
import logging
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.exc import IntegrityError

from .config import settings
from .db import SessionLocal
from .hub import hub
from .models import CloneAction, CloneItem

log = logging.getLogger("fleetpulse.clones")

# name → (party, fictional brand, category for the README, subject field, verbs → (reply event, next status))
CLONES: dict[str, dict[str, Any]] = {
    "voltgrid": {"party": "cpo", "brand": "VoltGrid", "category": "OCPI 2.2.1-style charge-point operator", "subject": "trip_id",
                 "verbs": {"accept": ("partner.cpo.slot_confirmed", "confirmed"), "reject": ("partner.cpo.slot_rejected", "rejected")}},
    "servicebay": {"party": "dealer", "brand": "ServiceBay", "category": "OEM dealer workshop scheduling", "subject": "vehicle_id",
                   "verbs": {"book": ("partner.dealer.slot_booked", "booked"), "mobile_van": ("partner.dealer.mobile_van", "mobile van sent")}},
    "shieldsure": {"party": "insurer", "brand": "ShieldSure", "category": "motor insurer FNOL intake", "subject": "trip_id",
                   "verbs": {"open_claim": ("partner.insurer.claim_opened", "claim open")}},
    "quickkart": {"party": "shipper", "brand": "QuickKart Merchant", "category": "marketplace shipper SLA console", "subject": "delivery_id",
                  "verbs": {"waive": ("partner.shipper.penalty_waived", "penalty waived"), "dispute": ("partner.shipper.penalty_disputed", "disputed")}},
    "pulsechat": {"party": "chat", "brand": "PulseChat", "category": "conversational delivery updates", "subject": "delivery_id",
                  "verbs": {"keep": ("partner.chat.keep", "kept"), "safe_drop": ("partner.chat.safe_drop", "safe-drop"),
                            "reschedule": ("customer.reschedule", "rescheduled")}},
    "wardroom": {"party": "city", "brand": "Ward War-Room", "category": "municipal ward control room", "subject": "hotspot_id",
                 "verbs": {"ack": ("partner.city.ack", "acknowledged"), "close_road": ("partner.city.closure", "road closed")}},
    "eway": {"party": "eway", "brand": "eWay Sandbox", "category": "GST e-way bill Part-B workflow (generic)", "subject": "delivery_id",
             "verbs": {"file": ("partner.eway.partb_updated", "filed")}},
}
PARTY_TO_CLONE = {c["party"]: n for n, c in CLONES.items()}
stats: dict[str, dict[str, Any]] = {n: {"received": 0, "via": {}, "last_at": None, "group": None, "consumed": 0, "errors": 0} for n in CLONES}
_seen: dict[str, float] = {}


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def receive(run_id: str, ev: dict[str, Any], via: str) -> None:
    """A partner.request reached a clone (first path wins; duplicates from the other path are dropped)."""
    p = ev.get("payload") or {}
    name = PARTY_TO_CLONE.get(p.get("party"))
    eid = ev.get("event_id")
    if not name or not eid or eid in _seen:
        return
    _seen[eid] = time.time()
    if len(_seen) > 20000:
        cut = time.time() - 900
        for k in [k for k, t in _seen.items() if t < cut]:
            _seen.pop(k, None)
    cfg = CLONES[name]
    subject = str(p.get(cfg["subject"]) or eid)
    st = stats[name]
    st["received"] += 1
    st["via"][via] = st["via"].get(via, 0) + 1
    st["last_at"] = time.time()
    with SessionLocal() as s:
        row = s.scalar(select(CloneItem).where(CloneItem.run_id == run_id, CloneItem.clone == name, CloneItem.subject == subject))
        hist = []
        if row:
            hist = (row.payload.get("history") or [])[-9:]
            hist.append({k: p.get(k) for k in ("verb", "lateness_min", "risk", "eta", "status") if p.get(k) is not None} | {"event_id": eid})
            row.payload = {**p, "history": hist, "request_event_id": eid, "event_time": ev.get("event_time")}
            row.request_event_id, row.updated_at = eid, _now()
            if row.status in ("closed",):
                row.status = "new"
        else:
            row = CloneItem(run_id=run_id, clone=name, subject=subject, status="new", request_event_id=eid, via=via,
                            payload={**p, "history": [], "request_event_id": eid, "event_time": ev.get("event_time")})
            s.add(row)
        s.commit()
        item = _item(row)
    await hub.publish("clone", {"clone": name, "via": via, "item": item, "request_event_id": eid,
                                "parent_event_ids": ev.get("parent_event_ids", [])[-3:]})


def _item(r: CloneItem) -> dict[str, Any]:
    return {"id": r.id, "subject": r.subject, "status": r.status, "via": r.via, "request_event_id": r.request_event_id,
            "payload": r.payload, "created_at": r.created_at.isoformat() if r.created_at else None,
            "updated_at": r.updated_at.isoformat() if r.updated_at else None}


# ---------------------------------------------------------------- per-clone Kafka consumer groups
_threads: list[threading.Thread] = []
_stop = threading.Event()


def start_consumers(loop: asyncio.AbstractEventLoop, run_id_of) -> None:
    """One consumer group per clone on workflow.v1 (kafka mode only). Each filters its own party."""
    from confluent_kafka import Consumer
    from .kafka_bridge import base_conf
    topic = settings.kafka_prefix + "workflow.v1"
    for name, cfg in CLONES.items():
        group = f"{settings.kafka_prefix}clone-{name}-v1"
        stats[name]["group"] = group

        def run(name=name, cfg=cfg, group=group) -> None:
            c = Consumer({**base_conf(), "group.id": group, "auto.offset.reset": "latest", "enable.auto.commit": True,
                          "client.id": f"fleetpulse-{name}"})
            c.subscribe([topic])
            while not _stop.is_set():
                for m in c.consume(num_messages=50, timeout=1.0):
                    if m.error():
                        stats[name]["errors"] += 1
                        continue
                    stats[name]["consumed"] += 1
                    try:
                        ev = json.loads(m.value())
                    except (TypeError, ValueError):
                        continue
                    if ev.get("event_type") != "partner.request" or (ev.get("payload") or {}).get("party") != cfg["party"]:
                        continue
                    run_id = ev.get("run_id") or run_id_of()
                    asyncio.run_coroutine_threadsafe(receive(run_id, ev, f"group {group}"), loop)
            c.close()

        t = threading.Thread(target=run, name=f"clone-{name}", daemon=True)
        t.start()
        _threads.append(t)


def stop_consumers() -> None:
    _stop.set()


# ---------------------------------------------------------------- REST
router = APIRouter(prefix="/api/clones", tags=["sandbox clones"])


@router.get("")
def list_clones():
    from .simulator import sim
    with SessionLocal() as s:
        out = []
        for name, cfg in CLONES.items():
            items = s.scalars(select(CloneItem).where(CloneItem.run_id == sim.run_id, CloneItem.clone == name)).all()
            out.append({"name": name, "brand": cfg["brand"], "category": cfg["category"], "party": cfg["party"],
                        "items": len(items), "open": sum(1 for i in items if i.status == "new"), **_stat(name)})
    return {"run_id": sim.run_id, "clones": out}


def _stat(name: str) -> dict[str, Any]:
    st = stats[name]
    lag = None
    if settings.mode == "kafka":
        from .pipeline_status import _cache
        g = next((g for g in (_cache.get("data") or {}).get("groups", []) if g.get("group") == st["group"]), None)
        lag = g.get("lag") if g else None
    return {"group": st["group"] or f"in-process ({settings.mode})", "lag": lag, "received": st["received"], "via": st["via"],
            "last_s_ago": None if not st["last_at"] else round(time.time() - st["last_at"], 1)}


@router.get("/{name}")
def board(name: str, limit: int = 60):
    from .simulator import sim
    if name not in CLONES:
        raise HTTPException(404, "unknown clone")
    with SessionLocal() as s:
        items = s.scalars(select(CloneItem).where(CloneItem.run_id == sim.run_id, CloneItem.clone == name)
                          .order_by(desc(CloneItem.updated_at)).limit(limit)).all()
        acts = s.scalars(select(CloneAction).where(CloneAction.run_id == sim.run_id, CloneAction.clone == name)
                         .order_by(desc(CloneAction.id)).limit(20)).all()
        return {"clone": name, **{k: v for k, v in CLONES[name].items() if k != "verbs"}, "verbs": list(CLONES[name]["verbs"]),
                "run_id": sim.run_id, "items": [_item(i) for i in items], **_stat(name),
                "actions": [{"request_id": a.request_id, "subject": a.subject, "verb": a.verb, "event_id": a.event_id,
                             "at": a.at.isoformat()} for a in acts]}


class Act(BaseModel):
    request_id: str = Field(min_length=6, max_length=64)
    subject: str
    verb: str
    data: dict[str, Any] = Field(default_factory=dict)


@router.post("/{name}/act")
async def act(name: str, a: Act):
    """Reply as the partner: becomes partner.<party>.<verb> on raw.ops.v1 → through the transform again."""
    from .simulator import sim
    from . import ledger
    cfg = CLONES.get(name)
    if not cfg or a.verb not in cfg["verbs"]:
        raise HTTPException(422, "unknown clone or verb")
    with SessionLocal() as s:
        prior = s.scalar(select(CloneAction).where(CloneAction.request_id == a.request_id))
        if prior:  # idempotent replay
            return {"status": "duplicate", "event_id": prior.event_id}
        row = s.scalar(select(CloneItem).where(CloneItem.run_id == sim.run_id, CloneItem.clone == name, CloneItem.subject == a.subject))
        if not row:
            raise HTTPException(404, "no such item on this board (the run may have restarted)")
        p = row.payload
        event_type, status = cfg["verbs"][a.verb]
        body = {k: p.get(k) for k in ("trip_id", "delivery_id", "vehicle_id", "station_id", "hotspot_id") if p.get(k) is not None}
        ref = f"{cfg['brand'][:2].upper()}-{uuid.uuid4().hex[:6].upper()}"
        body.update({"ref": ref, "request_event_id": row.request_event_id, **a.data})
        if event_type == "partner.cpo.slot_confirmed":
            body["reservation_id"] = ref
        elif event_type == "partner.dealer.slot_booked":
            body["booking_id"] = ref
        elif event_type == "partner.insurer.claim_opened":
            body["claim_id"] = ref
        elif event_type == "partner.eway.partb_updated":
            body.setdefault("vehicle_no", p.get("to_vehicle") or p.get("vehicle_id"))
        elif event_type == "partner.city.closure":
            body.setdefault("segment_id", a.data.get("segment_id") or "SEG-12")
        elif event_type == "customer.reschedule":
            from datetime import timedelta
            dl = datetime.fromisoformat(str(p.get("deadline")).replace("Z", "+00:00"))
            body.update({"new_deadline": (dl + timedelta(minutes=int(a.data.get("minutes", 45)))).isoformat(), "option": "chat"})
        eid = f"{name.upper()[:4]}-{uuid.uuid4().hex[:10]}"
        ev = {"schema_version": "1.0", "event_id": eid, "event_type": event_type, "source": f"sandbox-clone:{name}",
              "entity_id": a.subject, "trip_id": p.get("trip_id"), "vehicle_id": p.get("vehicle_id"), "payload": body}
        try:
            s.add(CloneAction(request_id=a.request_id, run_id=sim.run_id, clone=name, subject=a.subject, verb=a.verb, event_id=eid))
            row.status, row.updated_at = status, _now()
            s.commit()
        except IntegrityError:
            s.rollback()
            return {"status": "duplicate"}
        item = _item(row)
    sim.inject(ev)
    ledger.append(sim.run_id, f"clone.{name}.{a.verb}", a.subject, {"event_id": eid, "ref": ref})
    await hub.publish("clone", {"clone": name, "via": "reply", "item": item, "reply_event_id": eid, "reply_type": event_type})
    return {"status": "sent", "event_id": eid, "event_type": event_type, "ref": ref,
            "note": "Reply travels raw.ops.v1 → transform stage B/E → new trip state"}
