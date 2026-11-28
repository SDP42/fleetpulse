"""Pipeline SLO and data-quality scorecard."""
from datetime import datetime

import numpy as np
from fastapi import APIRouter
from sqlalchemy import select

from .. import projector
from ..db import SessionLocal
from ..models import Projection
from ..simulator import sim

router = APIRouter(prefix="/api")
EXPECTED_CADENCE_S = {"vehicle.gps": 5, "vehicle.ev": 30, "vehicle.health": 30, "road.status": 60, "zone.status": 60,
                      "charger.status": 120, "delivery.status": 30}
SLO_P95_MS = 3000  # concept target: event-to-screen p95 ≤ 3 s


def _pct(xs, q):
    return round(float(np.percentile(list(xs), q)), 2) if xs else None


@router.get("/quality")
def quality():
    c = sim.processor.counters
    q = projector.quality
    now = sim.clock
    feeds = []
    for et, f in sorted(q["feeds"].items()):
        age = None
        if f["last_event_time"]:
            age = round((now - datetime.fromisoformat(f["last_event_time"].replace("Z", "+00:00"))).total_seconds(), 1)
        cad = EXPECTED_CADENCE_S.get(et)
        feeds.append({"feed": et, "events": f["count"], "last_age_s": age, "expected_cadence_s": cad,
                      "status": "n/a" if cad is None or age is None else "fresh" if age <= 2 * cad else "late" if age <= 4 * cad else "stale"})
    with SessionLocal() as s:
        trips = [r.payload for r in s.scalars(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip"))]
    provisional = sum(1 for t in trips if t.get("freshness_status") != "fresh")
    p95 = _pct(q["end_to_end_ms"], 95)
    return {
        "run_id": sim.run_id, "clock_ist": sim.status()["clock_ist"],
        "latency_ms": {"process_p50": _pct(q["process_ms"], 50), "process_p95": _pct(q["process_ms"], 95),
                       "ingest_to_projection_p50": _pct(q["end_to_end_ms"], 50), "ingest_to_projection_p95": p95,
                       "ingest_to_projection_p99": _pct(q["end_to_end_ms"], 99), "samples": len(q["end_to_end_ms"]),
                       "slo_p95_ms": SLO_P95_MS, "slo_met": p95 is not None and p95 <= SLO_P95_MS},
        "data_quality": {"events_in": c["in"], "rejected_rate": round(c["rejected"] / max(1, c["in"]), 4),
                         "duplicate_rate": round(c["duplicates"] / max(1, c["in"]), 4),
                         "trips_provisional": provisional, "trips_total": len(trips)},
        "feeds": feeds,
        "note": "Latency measured in-process from ingestion to committed projection; browser render adds network + paint.",
    }


@router.get("/reports/handover.md")
def handover():
    """Shift handover briefing as Markdown."""
    from fastapi.responses import PlainTextResponse
    from ..features.handover import build
    return PlainTextResponse(build(), media_type="text/markdown")
