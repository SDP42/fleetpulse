"""Stream-ops APIs: data quality (fleetpulse-quality), notarised checkpoints (fleetpulse-notary) and the whole-system
pipeline topology for the /flow canvas."""
from __future__ import annotations

import json
import time
from typing import Any

from fastapi import APIRouter, HTTPException

from .. import ROOT, projector, stream_ops
from ..config import settings
from ..simulator import sim

router = APIRouter(prefix="/api")


def _transform_status(name: str) -> dict[str, Any]:
    """Where a transform runs right now: the freshest pipeline.metrics wins (condense > kafka-runner > in-process)."""
    rows = [(k.split("@", 1)[1], v) for k, v in projector.pipeline.get("transforms", {}).items() if k.startswith(f"{name}@")]
    live = [(rt, v) for rt, v in rows if time.time() - v["at"] < 30]
    rank = {"condense": 0, "kafka-runner": 1, "in-process": 2}
    live.sort(key=lambda r: rank.get(r[0], 3))
    if not live:
        return {"name": name, "state": "silent", "runtime": rows[0][0] if rows else None, "age_s": None, "payload": None}
    rt, v = live[0]
    return {"name": name, "state": "live", "runtime": rt, "age_s": round(time.time() - v["at"], 1), "payload": v["event"].get("payload")}


@router.get("/stream-quality")
def quality() -> dict[str, Any]:
    return {"scorecard": stream_ops.store["scorecard"], "drifts": list(stream_ops.store["drifts"])[:40],
            "transform": _transform_status("fleetpulse-quality")}


@router.post("/stream-quality/inject")
async def quality_inject() -> dict[str, Any]:
    """Send the generator's malformed samples through the real path: raw topic → stage B → rejected.v1 → quality."""
    sim.inject_malformed()
    return {"ok": True, "note": "malformed samples queued at the current scenario time"}


def _chain(cps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_hash = {c["hash"]: c for c in cps}
    out = []
    for c in cps:
        prev_ok = c["prev_hash"] == "0" * 64 or c["prev_hash"] in by_hash or c["seq"] == min(x["seq"] for x in cps)
        out.append({k: v for k, v in c.items() if k != "leaves"} | {"leaf_count": len(c["leaves"]), "linked": prev_ok,
                                                                   "types": sorted({x.get("event_type", "?") for x in c["leaves"]})})
    return out


@router.get("/notary")
def notary() -> dict[str, Any]:
    cps = list(stream_ops.store["checkpoints"])
    return {"checkpoints": _chain(cps)[:60], "head": cps[0]["hash"] if cps else None,
            "sealed_records": sum(len(c["leaves"]) for c in cps), "transform": _transform_status("fleetpulse-notary")}


def _find(seq: int, hash_prefix: str | None) -> dict[str, Any]:
    for c in stream_ops.store["checkpoints"]:
        if c["seq"] == seq and (not hash_prefix or c["hash"].startswith(hash_prefix)):
            return c
    raise HTTPException(404, "checkpoint not found")


@router.get("/notary/{seq}/verify")
def notary_verify(seq: int, h: str | None = None) -> dict[str, Any]:
    return stream_ops.verify(_find(seq, h))


@router.get("/notary/{seq}/leaves")
def notary_leaves(seq: int, h: str | None = None) -> dict[str, Any]:
    cp = _find(seq, h)
    return {"seq": cp["seq"], "merkle_root": cp["merkle_root"], "prev_hash": cp["prev_hash"], "hash": cp["hash"], "count": cp["count"],
            "leaves": [{**x, **p} for x, p in zip(cp["leaves"], stream_ops.leaf_payloads(cp))]}


# ------------------------------------------------------------------ topology for /flow
TRANSFORMS = ("fleetpulse-processor", "pulse-city", "fleetpulse-quality", "fleetpulse-notary")
SOURCES = [
    {"id": "src:generator", "label": "Synthetic fleet", "sub": "seeded generator, 41 vans", "out": ["raw.vehicle.v1", "raw.ops.v1", "raw.infra.v1"]},
    {"id": "src:probe", "label": "probe-telematics", "sub": "Condense Data Simulator", "out": ["raw.vehicle.v1"], "condense": True},
    {"id": "src:apps", "label": "Driver + customer apps", "sub": "reports, reschedules, approvals", "out": ["raw.ops.v1"]},
    {"id": "src:meteo", "label": "Open-Meteo (live)", "sub": "rain, tide, air", "out": ["raw.context.v1"]},
    {"id": "src:clones", "label": "Partner replies", "sub": "7 sandbox companies", "out": ["raw.ops.v1"]},
]


def _manifest(name: str) -> dict[str, Any]:
    try:
        return json.loads((ROOT / "condense" / name / "topology.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"inputs": [], "outputs": []}


@router.get("/pipeline/topology")
def topology() -> dict[str, Any]:
    from .. import clones
    counts = dict(projector.stats["by_topic"])
    transforms = []
    for name in TRANSFORMS:
        m = _manifest(name)
        st = _transform_status(name)
        transforms.append({"id": f"tf:{name}", "label": name, "inputs": m.get("inputs", []), "outputs": m.get("outputs", []),
                           "consumer_group": m.get("consumer_group"), **{k: st[k] for k in ("state", "runtime", "age_s")},
                           "metrics": st["payload"]})
    topics = sorted({t for tf in transforms for t in tf["inputs"] + tf["outputs"]} | {"ml.v1"})
    sinks = [{"id": "sink:app", "label": "Control room projector", "sub": "FastAPI + WebSocket", "in": ["state.v1", "alerts.v1", "rejected.v1", "workflow.v1", "ml.v1"]}]
    for name, cfg in clones.CLONES.items():
        s = clones.stats.get(name, {})
        sinks.append({"id": f"sink:{name}", "label": cfg["brand"], "sub": f"group {s.get('group') or f'clone-{name}-v1'}", "in": ["workflow.v1"],
                      "received": s.get("received", 0), "party": cfg["party"]})
    return {"mode": settings.mode, "prefix": settings.kafka_prefix or "outliers_", "sources": SOURCES, "transforms": transforms,
            "topics": [{"id": f"topic:{t}", "name": t, "count": counts.get(t, 0)} for t in topics], "sinks": sinks,
            "budget": {"topics_used": 9, "topics_cap": 10, "connectors_cap": 10}, "rates": stream_ops.flow_rates(), "at": time.time()}
