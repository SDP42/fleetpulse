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


# What each stage-B error code means (fleetpulse_processor.validate raises these).
ERROR_CODES = {
    "NOT_OBJECT": "The record is not a JSON object.",
    "MISSING_ENVELOPE": "An envelope field (schema_version, event_id, event_type, event_time, source, entity_id, payload) is empty.",
    "UNKNOWN_VERSION": "schema_version is not 1.x; the record is quarantined, not guessed at.",
    "UNKNOWN_TYPE": "event_type is not one the pipeline accepts.",
    "BAD_TIME": "A timestamp is not RFC 3339 with a timezone.",
    "BAD_PAYLOAD": "payload is not an object.",
    "MISSING_FIELD": "A required payload field is missing.",
    "BAD_TYPE": "A numeric field holds a non-number.",
    "OUT_OF_RANGE": "A number is outside its physical range.",
    "OVER_CAPACITY": "Occupied exceeds capacity (zones, charger ports).",
    "BAD_ENUM": "A value is not one of the allowed options.",
    "OUT_OF_REGION": "A third-party probe reported a position outside the Mumbai service area.",
}
_EXTRA = {
    "zone.status": ["occupied + held ≤ capacity (OVER_CAPACITY)"],
    "charger.status": ["occupied_ports ≤ total_ports (OVER_CAPACITY)"],
    "charger.observed": ["outcome ∈ {session_started, failed} (BAD_ENUM)"],
    "driving.event": ["kind ∈ {harsh_brake, harsh_accel, overspeed} (BAD_ENUM)"],
    "customer.reschedule": ["delivery_id and new_deadline required (MISSING_FIELD)", "new_deadline is RFC 3339 (BAD_TIME)"],
    "vehicle.gps": ["Condense telematics probes must fall inside the service area (OUT_OF_REGION)"],
}
INJECT_PREVIEW = [
    {"event_type": "vehicle.ev", "what": "soc_pct = 140", "expect": "OUT_OF_RANGE"},
    {"event_type": "vehicle.gps", "what": "lat = 123", "expect": "OUT_OF_RANGE"},
    {"event_type": "zone.status", "what": "occupied 3 > capacity 1", "expect": "OVER_CAPACITY"},
    {"event_type": "vehicle.gps", "what": "schema_version 9.0", "expect": "UNKNOWN_VERSION"},
]


def _contract() -> dict[str, Any]:
    from fleetpulse_processor.contracts import ENVELOPE_REQUIRED, INPUT_TYPES
    from fleetpulse_processor.partners import REPLIES
    from fleetpulse_processor.validate import RULES
    types = {}
    for et in sorted(INPUT_TYPES):
        fields = [{"field": f, "min": lo, "max": hi, "required": req} for f, lo, hi, req in RULES.get(et, [])]
        fields += [{"field": f, "min": None, "max": None, "required": True} for f in REPLIES.get(et, ())]
        types[et] = {"fields": fields, "extra": _EXTRA.get(et, [])}
    return {"envelope": list(ENVELOPE_REQUIRED), "types": types, "codes": ERROR_CODES}


@router.get("/stream-quality")
def quality() -> dict[str, Any]:
    from ..simulator import input_topic
    card = stream_ops.store["scorecard"] or {}
    seen = dict(projector.stats.get("by_type", {}))
    scored = {s["source_event_type"]: s for s in card.get("sources", [])}
    sources = []
    for et in sorted(set(seen) | set(scored)):
        sc = scored.get(et, {})
        sources.append({"source_event_type": et, "topic": input_topic(et) if et != "unknown" else None, "inputs": seen.get(et, 0),
                        "rejected_window": sc.get("rejected_window", 0), "rejected_total": sc.get("rejected_total", 0),
                        "health": sc.get("health", 100), "reasons": sc.get("reasons", {}), "drifting": sc.get("drifting", False),
                        "last_error": sc.get("last_error"), "payload_keys": sc.get("payload_keys")})
    codes: dict[str, int] = {}
    for s in card.get("sources", []):
        for k, v in s.get("reasons", {}).items():
            codes[k] = codes.get(k, 0) + v
    return {"scorecard": stream_ops.store["scorecard"], "drifts": list(stream_ops.store["drifts"])[:40],
            "transform": _transform_status("fleetpulse-quality"), "sources": sources, "codes": codes,
            "history": list(stream_ops.store["score_hist"]), "contract": _contract(), "inject_preview": INJECT_PREVIEW}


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
    {"id": "src:meteo", "label": "open-meteo-feed", "sub": "live rain, tide, air (Open-Meteo)", "out": ["raw.context.v1"], "connector": "open-meteo-feed"},
    {"id": "src:clones", "label": "Partner replies", "sub": "7 sandbox companies", "out": ["raw.ops.v1"]},
]


def _manifest(name: str) -> dict[str, Any]:
    try:
        return json.loads((ROOT / "condense" / name / "topology.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"inputs": [], "outputs": []}


def connectors_manifest() -> dict[str, Any]:
    """condense/connectors.json: every Condense connector, its status and the caps (rulebook §07: 10 connectors)."""
    try:
        return json.loads((ROOT / "condense" / "connectors.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"connectors": [], "caps": {"connectors": 10, "topics": 10}, "topics": []}


def _budget(man: dict[str, Any]) -> dict[str, Any]:
    cons = man.get("connectors", [])
    def reporting(c: dict[str, Any]) -> bool:  # heartbeats carry the code folder name (dir), not the Condense node title
        if not c.get("dir"):
            return False
        st = _transform_status(c["dir"])
        return st["runtime"] == "condense" and st["state"] == "live"
    live = {c["name"] for c in cons if reporting(c)}
    return {"topics_used": len(man.get("topics", [])) or 9, "topics_cap": man.get("caps", {}).get("topics", 10),
            "connectors_cap": man.get("caps", {}).get("connectors", 10),
            "connectors_deployed": sum(c["status"] == "deployed" or c["name"] in live for c in cons),
            "connectors_planned": sum(c["status"] in ("deployed", "ready", "planned") for c in cons),
            "connectors": [{"name": c["name"], "kind": c["kind"], "status": "deployed" if c["name"] in live else c["status"],
                            "reporting": c["name"] in live} for c in cons]}


@router.get("/pipeline/connectors")
def connectors() -> dict[str, Any]:
    """The connector budget for the README / judges: what is deployed in Condense, what is ready, and the cap."""
    return _budget(connectors_manifest())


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
    sources = []
    for src in SOURCES:  # connector-backed sources carry their live status (pipeline.metrics heartbeats)
        if src.get("connector"):
            st = _transform_status(src["connector"])
            src = {**src, "state": st["state"], "runtime": st["runtime"], "condense": st["runtime"] == "condense" and st["state"] == "live"}
        sources.append(src)
    gw = _transform_status("partner-gateway")
    sinks = [{"id": "sink:app", "label": "Control room projector", "sub": "FastAPI + WebSocket", "in": ["state.v1", "alerts.v1", "rejected.v1", "workflow.v1", "ml.v1"]}]
    if gw["state"] == "live":  # the Condense output connector delivering partner.request to HTTPS webhooks
        c = (gw["payload"] or {}).get("counters", {})
        sinks.append({"id": "sink:partner-gateway", "label": "partner-gateway", "sub": f"{(gw['payload'] or {}).get('mode', 'dry-run')} · {sum(c.values())} delivered",
                      "in": ["workflow.v1"], "received": sum(c.values()), "party": "webhooks", "runtime": gw["runtime"], "condense": gw["runtime"] == "condense"})
    for name, cfg in clones.CLONES.items():
        s = clones.stats.get(name, {})
        sinks.append({"id": f"sink:{name}", "label": cfg["brand"], "sub": f"group {s.get('group') or f'clone-{name}-v1'}", "in": ["workflow.v1"],
                      "received": s.get("received", 0), "party": cfg["party"]})
    return {"mode": settings.mode, "prefix": settings.kafka_prefix or "outliers_", "sources": sources, "transforms": transforms,
            "topics": [{"id": f"topic:{t}", "name": t, "count": counts.get(t, 0)} for t in topics], "sinks": sinks,
            "budget": _budget(connectors_manifest()), "rates": stream_ops.flow_rates(), "at": time.time()}
