"""Downstream Condense transforms (fleetpulse-quality, fleetpulse-notary): in-process hosting + their read models.

Same rule as pulse-city: the identical engine code runs inside the API process until a deployed copy (runtime other
than in-process) has published `pipeline.metrics` in the last 30 s; then the in-process copy steps aside and the
deployed transform's outputs arrive through Kafka like every other output.
"""
from __future__ import annotations

import asyncio
import time
from collections import deque
from typing import Any

from sqlalchemy import select

from fleetpulse_notary.engine import canonical, checkpoint_hash, merkle_root, sha, NotaryProcessor
from fleetpulse_quality.engine import QualityProcessor

from .db import SessionLocal
from .models import EventLog

quality_tf = QualityProcessor(runtime="in-process")
notary_tf = NotaryProcessor(runtime="in-process")

store: dict[str, Any] = {"scorecard": None, "drifts": deque(maxlen=100), "checkpoints": deque(maxlen=300),
                         "score_hist": deque(maxlen=120)}  # ~20 min of 10 s scorecards

# Cumulative per-topic and per-partner-group counts, sampled every FLOW_STEP seconds, so /flow can show rates and a
# throughput history the moment it opens (no warm-up while the browser diffs its own polls).
FLOW_STEP = 2.0
flow_samples: deque = deque(maxlen=91)


def sample_flow(now: float | None = None) -> None:
    from . import clones, projector
    flow_samples.append({"t": now if now is not None else time.time(), "topics": dict(projector.stats["by_topic"]),
                         "sinks": {n: s.get("received", 0) for n, s in clones.stats.items()}})


def flow_rates(window: int = 3) -> dict[str, Any]:
    """Per-second rates from consecutive samples: current (mean of the last `window` steps) and the full history."""
    rows = list(flow_samples)
    hist = []
    for a, b in zip(rows, rows[1:]):
        dt = max(0.25, b["t"] - a["t"])
        hist.append({"t": round(b["t"], 2),
                     "topics": {k: round(max(0, v - a["topics"].get(k, 0)) / dt, 2) for k, v in b["topics"].items()},
                     "sinks": {k: round(max(0, v - a["sinks"].get(k, 0)) / dt, 2) for k, v in b["sinks"].items()}})
    tail = hist[-window:]
    cur = lambda part: {k: round(sum(h[part].get(k, 0) for h in tail) / len(tail), 2) for k in (tail[-1][part] if tail else {})}
    return {"step_s": FLOW_STEP, "topics": cur("topics"), "sinks": cur("sinks"), "history": hist}


def _deployed(name: str) -> bool:
    from . import projector
    return any(k.startswith(f"{name}@") and not k.endswith("@in-process") and time.time() - v["at"] < 30
               for k, v in projector.pipeline.get("transforms", {}).items())


async def _emit(run_id: str, outs: list[tuple[str, str, dict]]) -> None:
    from . import projector
    for topic, _key, ev in outs:
        ev.setdefault("run_id", run_id)
        await projector.project(run_id, topic, ev)


async def observe(run_id: str, topic: str, ev: dict[str, Any]) -> None:
    """Called by the projector for every output record: feed the downstream transforms their subscribed topics."""
    et = ev.get("event_type")
    if topic in ("rejected.v1", "state.v1") and (et == "rejected" or (et == "pipeline.metrics" and topic == "state.v1")):
        if not _deployed("fleetpulse-quality"):
            await _emit(run_id, quality_tf.handle(ev))
    if topic in ("alerts.v1", "workflow.v1") and not _deployed("fleetpulse-notary"):
        await _emit(run_id, notary_tf.handle(ev, topic=topic))


async def ticker(get_run_id) -> None:
    """Time-driven outputs (scorecards every 10 s, seals every 15 s, metrics every 5 s) for the in-process copies."""
    last_sample = 0.0
    while True:
        await asyncio.sleep(1.0)
        try:
            if time.time() - last_sample >= FLOW_STEP - 0.05:
                last_sample = time.time()
                sample_flow(last_sample)
            run_id = get_run_id()
            if not _deployed("fleetpulse-quality"):
                await _emit(run_id, quality_tf.tick())
            if not _deployed("fleetpulse-notary"):
                await _emit(run_id, notary_tf.tick())
        except Exception:  # a ticker must never die
            pass


# ------------------------------------------------------------------ read models (filled by the projector)
def record(ev: dict[str, Any], topic: str) -> None:
    et = ev.get("event_type")
    if et == "quality.scorecard":
        store["scorecard"] = {**ev["payload"], "event_id": ev.get("event_id"), "event_time": ev.get("event_time"), "source": ev.get("source")}
        p = ev["payload"]
        store["score_hist"].append({"t": time.time(), "health": p.get("overall_health"), "reject_rate": p.get("reject_rate"),
                                    "rejected_total": p.get("rejected_total"), "inputs_total": p.get("inputs_total")})
    elif et == "quality.drift":
        store["drifts"].appendleft({**ev["payload"], "event_id": ev.get("event_id"), "source": ev.get("source")})
    elif et == "ledger.checkpoint":
        cp = {**ev["payload"], "event_id": ev.get("event_id"), "event_time": ev.get("event_time"), "source": ev.get("source")}
        if not any(c["hash"] == cp["hash"] for c in store["checkpoints"]):
            store["checkpoints"].appendleft(cp)


def verify(cp: dict[str, Any]) -> dict[str, Any]:
    """Recompute a checkpoint from the app's own event log: every leaf, the Merkle root and the chained hash."""
    ids = [x["event_id"] for x in cp["leaves"]]
    with SessionLocal() as s:
        rows = {r.event_id: r.payload for r in s.scalars(select(EventLog).where(EventLog.event_id.in_(ids)))}
    leaves = []
    for x in cp["leaves"]:
        p = rows.get(x["event_id"])
        mine = sha(canonical(p)) if p is not None else None
        leaves.append({**x, "recomputed": mine, "status": "missing" if mine is None else "match" if mine == x["leaf"] else "mismatch"})
    root = merkle_root([x["recomputed"] or "" for x in leaves]) if all(x["recomputed"] for x in leaves) else None
    h = checkpoint_hash(cp["seq"], cp["merkle_root"], cp["prev_hash"], cp["count"])
    ok_leaves = all(x["status"] == "match" for x in leaves)
    return {"seq": cp["seq"], "hash": cp["hash"], "leaves": leaves, "recomputed_root": root, "root_ok": root == cp["merkle_root"],
            "hash_ok": h == cp["hash"], "ok": ok_leaves and root == cp["merkle_root"] and h == cp["hash"],
            "missing": sum(x["status"] == "missing" for x in leaves), "mismatched": sum(x["status"] == "mismatch" for x in leaves)}


def leaf_payloads(cp: dict[str, Any]) -> list[dict[str, Any]]:
    """The exact records behind a checkpoint, for the browser's independent (WebCrypto) recomputation."""
    ids = [x["event_id"] for x in cp["leaves"]]
    with SessionLocal() as s:
        rows = {r.event_id: r.payload for r in s.scalars(select(EventLog).where(EventLog.event_id.in_(ids)))}
    return [{"event_id": i, "canonical": canonical(rows[i]).decode() if i in rows else None} for i in ids]
