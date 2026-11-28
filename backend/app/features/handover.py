"""Shift handover report — the briefing a dispatcher writes by hand at shift change, generated from evidence.

Deterministic Markdown so it is reproducible and auditable; every figure links back to stored records.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import desc, select

from .. import ledger
from ..db import SessionLocal
from ..models import AutomationRun, Projection, TripChange
from ..simulator import sim

IST = timezone(timedelta(hours=5, minutes=30))


def _hm(iso: str) -> str:
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(IST).strftime("%H:%M")


def build() -> str:
    from ..routers.quality import quality
    run = sim.run_id
    with SessionLocal() as s:
        trips = [r.payload for r in s.scalars(select(Projection).where(Projection.run_id == run, Projection.kind == "trip"))]
        hazards = [r.payload for r in s.scalars(select(Projection).where(Projection.run_id == run, Projection.kind == "hazard"))]
        autos = s.scalars(select(AutomationRun).where(AutomationRun.run_id == run)).all()
        changes = s.scalars(select(TripChange).where(TripChange.run_id == run).order_by(desc(TripChange.id)).limit(200)).all()
    q = quality()
    ver = ledger.verify()
    late = [t for t in trips if t["lateness_min"] > 0]
    pending = [a for a in autos if a.status == "pending_approval"]
    by_tier: dict[str, int] = {}
    for a in autos:
        if a.status in ("executed", "approved"):
            by_tier[a.tier] = by_tier.get(a.tier, 0) + 1
    biggest = sorted(changes, key=lambda c: -abs(c.payload["risk_to"] - c.payload["risk_from"]))[:5]
    L = [f"# Shift handover — run {run}", "",
         f"Generated {datetime.now(IST):%d %b %Y %H:%M} IST · scenario clock {sim.status()['clock_ist']} IST · synthetic data", "",
         "## Deliveries", "",
         "| Delivery | Vehicle | ETA | Due | Status | Risk |", "|---|---|---|---|---|---|"]
    for t in sorted(trips, key=lambda t: -t["risk"]["R"]):
        st = f"+{t['lateness_min']:.0f} min late" if t["lateness_min"] > 0 else "on time"
        L.append(f"| {t['delivery_id']} | {t['vehicle_id']} | {_hm(t['eta'])} | {_hm(t['deadline'])} | {st} | "
                 f"{t['risk']['R']:.0f} ({t['risk']['band']}) |")
    L += ["", f"**{len(late)} of {len(trips)}** deliveries projected late."]
    L += ["", "## Needs attention from the next shift", ""]
    L += [f"- ⏳ **{a.summary}** — awaiting approval ({a.rule})" for a in pending] or ["- Nothing waiting for approval."]
    for t in late:
        top = next((c for c in t.get("candidates", []) if c.get("rank") == 1), None)
        L.append(f"- {t['delivery_id']}: {', '.join(t['reason_codes'])}" + (f" → best option **{top['label']}**" if top else ""))
    L += ["", "## What automation did", ""]
    L += [f"- {tier.replace('_', ' ')}: {n}" for tier, n in sorted(by_tier.items())] or ["- No automations executed."]
    L += [f"- {a.rule.replace('_', ' ')}: {a.summary}" for a in autos if a.status == "executed"][:8]
    L += ["", "## City & hazards", ""]
    L += [f"- {h['name']}: {h['status']} ({h['distinct_vehicles']} probes, confidence {h['confidence']:.0%})" for h in hazards] \
        or ["- No hazards detected."]
    L += ["", "## Biggest risk changes", ""]
    L += [f"- {c.trip_id} @ {_hm(c.at)}: {c.sentence}" for c in biggest] or ["- None recorded."]
    lat = q["latency_ms"]
    dq = q["data_quality"]
    L += ["", "## Pipeline health", "",
          f"- Ingest→projection p95 **{lat['ingest_to_projection_p95']} ms** (SLO {lat['slo_p95_ms']} ms: {'met' if lat['slo_met'] else 'not met'})",
          f"- Events {dq['events_in']} · rejected {dq['rejected_rate']:.1%} · duplicates {dq['duplicate_rate']:.1%} · "
          f"provisional trips {dq['trips_provisional']}/{dq['trips_total']}",
          f"- Stale feeds: {', '.join(f['feed'] for f in q['feeds'] if f['status'] == 'stale') or 'none'}",
          "", "## Audit", "",
          f"- Ledger {'✅ verified' if ver['valid'] else '❌ BROKEN at seq ' + str(ver.get('broken_at_seq'))}: "
          f"{ver['entries']} entries, head `{ver.get('head', '')[:16]}…`", ""]
    return "\n".join(L)
