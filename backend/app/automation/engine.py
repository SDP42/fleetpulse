"""Automation engine: reacts to projected stream outputs and applies the tiered policy.

Every decision is persisted (automation_run) and broadcast, so the control room shows what ran on its
own, what is inside its undo window, and what waits for a human — with the reason for each tier.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from ..db import SessionLocal
from ..hub import hub
from ..models import AutomationRun
from .policy import RULES, effective_tier


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _ist(iso: str) -> str:
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(timezone(timedelta(hours=5, minutes=30))).strftime("%H:%M")


def _dict(a: AutomationRun) -> dict[str, Any]:
    rule = RULES[a.rule]
    return {"id": a.id, "run_id": a.run_id, "rule": a.rule, "title": rule.title, "party": rule.party, "tier": a.tier,
            "policy_tier": rule.tier, "escalated_by": a.escalated_by, "why_tier": rule.why_tier, "status": a.status,
            "target": a.target, "summary": a.summary, "payload": a.payload, "decided_by": a.decided_by,
            "execute_after": a.execute_after.isoformat() if a.execute_after else None,
            "created_at": a.created_at.isoformat(), "updated_at": a.updated_at.isoformat()}


def _wf(item: dict[str, Any], kind: str) -> None:
    """Every automation transition is a workflow event on Kafka (event-carried state for other consumers)."""
    from ..kafka_bridge import emit
    emit("workflow.v1", f"{item['rule']}:{item['target']}", {"event_type": f"workflow.{kind}", "run_id": item.get("run_id"),
                                                             "automation": item, "at": _now().isoformat()})


async def _fire(run_id: str, key: str, target: str, summary: str, dedupe: str, payload: dict,
                signals: set[str] | None = None) -> None:
    rule = RULES[key]
    tier, hits = effective_tier(rule, signals or set())
    if tier == "prohibited":
        return
    status = {"autonomous": "executed", "auto_with_undo": "undo_window", "human_required": "pending_approval"}[tier]
    row = AutomationRun(run_id=run_id, rule=key, tier=tier, escalated_by=hits, status=status, target=target,
                        summary=summary[:300], dedupe_key=f"{key}:{dedupe}"[:120], payload=payload,
                        execute_after=_now() + timedelta(seconds=rule.undo_seconds) if tier == "auto_with_undo" else None)
    with SessionLocal() as s:
        s.add(row)
        try:
            s.commit()
        except IntegrityError:
            return  # already decided for this case
        s.refresh(row)
        out = _dict(row)
    from .. import ledger
    ledger.append(run_id, f"automation.{status}", key, {"id": out["id"], "tier": tier, "escalated_by": hits,
                                                         "target": target, "summary": out["summary"]})
    await hub.publish("automation", out)
    _wf(out, status)
    if status == "executed":
        await _effect(out)
    elif status == "pending_approval":
        from ..integrations.partners import webhook
        await webhook(f"🟠 FleetPulse needs approval: {rule.title} — {summary}")


async def _effect(item: dict[str, Any]) -> None:
    """Carry out the partner-side effect (HTTP call to a clone or real provider) and record the response."""
    from ..integrations.partners import dispatch
    result = await dispatch(item["rule"], item["id"], item["payload"])
    if result is None:
        return
    from .. import ledger
    ledger.append(item.get("run_id", ""), "partner.call", item["rule"],
                  {"automation_id": item["id"], "url": result.get("url"), "http_status": result.get("http_status"),
                   "target": result.get("target")})
    with SessionLocal() as s:
        a = s.get(AutomationRun, item["id"])
        a.payload = {**a.payload, "partner": result}
        a.updated_at = _now()
        s.commit()
        out = _dict(a)
    await hub.publish("automation", out)
    _wf(out, "partner_called")


# ---------------------------------------------------------------------- triggers
async def handle(run_id: str, kind: str, d: dict[str, Any]) -> None:
    if kind == "rejected":
        await _fire(run_id, "quarantine_bad_events", d.get("source_event_id") or "?",
                    f"Quarantined {d.get('source_event_type')} {d.get('source_event_id')}: {d.get('error_code')}",
                    d.get("source_event_id") or "?", {"reason": d.get("reason"), "error_code": d.get("error_code")})
    elif kind == "hazard" and d.get("event_type") == "city.hazard_opened":
        await _fire(run_id, "city_hazard_broadcast", d["hotspot_id"],
                    f"Waterlogging probable at {d['name']} ({d['distinct_vehicles']} probes, conf {d['confidence']:.0%})",
                    d["hotspot_id"], {"hotspot": d["hotspot_id"], "confidence": d["confidence"], "rain_mm_h": d["rain_mm_h"]},
                    {"low_confidence"} if d["confidence"] < 0.8 else set())
    elif kind == "alert" and d.get("event_type") == "alert.opened":
        from ..features import evidence
        with SessionLocal() as s:
            try:
                pack = evidence.build_pack(s, run_id, d["trip_id"])
            except LookupError:
                return
        await _fire(run_id, "evidence_snapshot", d["trip_id"],
                    f"Sealed evidence pack for {d['trip_id']} at case open (sha256 {pack['integrity']['digest'][:10]}…)",
                    d.get("alert_id", d["trip_id"]), {"digest": pack["integrity"]["digest"], "by_party_min": pack["by_party_min"]})
    elif kind == "trip":
        await _trip(run_id, d)


async def _trip(run_id: str, t: dict[str, Any]) -> None:
    tid, band, late = t["trip_id"], t["risk"]["band"], t["lateness_min"]
    signals: set[str] = set()
    if t.get("freshness_status") != "fresh":
        signals.add("provisional")
    if band == "urgent" or t["risk"].get("critical"):
        signals.add("urgent")
    if t["risk"].get("critical"):
        signals.add("critical")
    if late > 20:
        signals.add("large_delay")

    if t.get("missing_inputs") and t["state_version"] >= 6:  # ignore warm-up gaps before first readings arrive
        await _fire(run_id, "flag_stale_feed", tid, f"{tid}: inputs missing/stale → {', '.join(t['missing_inputs'])}; "
                    "suppressing confident recommendations", f"{tid}:{','.join(sorted(t['missing_inputs']))}",
                    {"missing": t["missing_inputs"]})

    cands = t.get("candidates") or []
    for c in cands:  # backup vehicles failing health checks leave the pool automatically
        if c["candidate_id"].startswith("reassign:") and "HEALTH_CLEAR" in c["rejected_reasons"]:
            vid = c["candidate_id"].split(":", 1)[1]
            detail = next((x["detail"] for x in c["constraint_checks"] if x["code"] == "HEALTH_CLEAR"), "")
            await _fire(run_id, "health_quarantine_pool", vid, f"{vid} excluded from backup pool ({detail})", vid,
                        {"vehicle_id": vid, "reasons": detail})
            await _fire(run_id, "dealer_slot_draft", vid, f"Drafted off-shift dealer slot for {vid} (22:00–06:00)", vid,
                        {"vehicle_id": vid, "window": "22:00–06:00", "status": "draft"})
    if t["risk"].get("critical"):
        await _fire(run_id, "remove_from_service", t["vehicle_id"],
                    f"{t['vehicle_id']} raised a critical flag ({', '.join(r for r in t['reason_codes'] if 'TEMP' in r or 'FAULT' in r)})",
                    t["vehicle_id"], {"vehicle_id": t["vehicle_id"], "trip_id": tid})

    if band == "routine" and late <= 0 and not t["risk"].get("critical"):
        await _expire_pending(run_id, tid, "trip recovered (on time, routine risk) — recommendation no longer needed")
    if t.get("choice") or band in ("routine",):
        if (t.get("choice") or {}).get("kind") == "reassign":
            await _fire(run_id, "ewaybill_partB", tid, f"Part-B vehicle update for {t['delivery_id']} → {t['vehicle_id']}",
                        f"{tid}:{t['vehicle_id']}", {"trip_id": tid, "vehicle_id": t["vehicle_id"]})
        return

    if late >= 5:
        bucket = int(late // 10)
        await _fire(run_id, "customer_eta_notice", tid,
                    f"Tell {t.get('customer', 'customer')} that {t['delivery_id']} is ~{round(late)} min late",
                    f"{tid}:{bucket}", {"trip_id": tid, "lateness_min": late, "eta": t["eta"]}, signals)
    current_wait = (t.get("breakdown_min") or {}).get("bay_wait") or 0
    for c in cands:
        if not c["feasible"]:
            continue
        cid = c["candidate_id"]
        if cid.startswith("alt_bay:") and current_wait - c["wait_min"] > 5:
            await _fire(run_id, "bay_soft_hold", tid, f"Soft-hold {cid.split(':')[1]} for {t['delivery_id']} "
                        f"(saves {current_wait - c['wait_min']:.0f} min wait)", tid, {"candidate": cid, "trip_id": tid}, signals)  # one bay hold per trip
        if cid.startswith("charge:") and "LOW_RESERVE" in t["reason_codes"]:
            await _fire(run_id, "charger_soft_hold", tid, f"Soft-hold {cid.split(':')[1]} for {t['vehicle_id']} "
                        f"(arrival charge {t.get('arrival_soc_pct')}% < reserve)", tid, {"candidate": cid, "trip_id": tid}, signals)
            break  # best-ranked feasible charger only; one hold per trip
    top = next((c for c in cands if c.get("rank") == 1), None)
    if top and top["candidate_id"].startswith("reassign:") and band in ("high", "urgent"):
        await _fire(run_id, "reassign_vehicle", tid, f"{top['label']} for {t['delivery_id']} → ETA "
                    f"{_ist(top['eta'])} IST ({'on time' if top['lateness_min'] <= 0 else '+' + str(top['lateness_min']) + ' min'})",
                    f"{tid}:{top['candidate_id']}", {"trip_id": tid, "candidate_id": top["candidate_id"], "from_vehicle": t["vehicle_id"],
                                                    "expected_version": t["state_version"]})


async def _expire_pending(run_id: str, trip_id: str, reason: str) -> None:
    """Recommendations expire on material state change (spec): withdraw approvals nobody needs any more."""
    with SessionLocal() as s:
        rows = s.scalars(select(AutomationRun).where(AutomationRun.run_id == run_id, AutomationRun.target == trip_id,
                                                     AutomationRun.status == "pending_approval",
                                                     AutomationRun.rule == "reassign_vehicle")).all()
        for a in rows:
            a.status, a.decided_by, a.updated_at = "expired", "system", _now()
            a.payload = {**a.payload, "expired_reason": reason}
        s.commit()
        out = [_dict(a) for a in rows]
    from .. import ledger
    for o in out:
        ledger.append(run_id, "automation.expired", o["rule"], {"id": o["id"], "reason": reason})
        await hub.publish("automation", o)


# ---------------------------------------------------------------------- lifecycle
async def tick() -> None:
    """Finalize undo windows whose time has passed."""
    with SessionLocal() as s:
        due = s.scalars(select(AutomationRun).where(AutomationRun.status == "undo_window",
                                                    AutomationRun.execute_after <= _now())).all()
        for a in due:
            a.status, a.updated_at = "executed", _now()
        s.commit()
        out = [_dict(a) for a in due]
    for o in out:
        await hub.publish("automation", o)
        await _effect(o)


async def decide(run_id_id: int, decision: str, actor: str) -> dict[str, Any]:
    """approve / reject a pending item, or undo one still inside its window."""
    from ..simulator import sim
    with SessionLocal() as s:
        a = s.get(AutomationRun, run_id_id)
        if not a:
            raise LookupError("automation not found")
        allowed = {"approve": ("pending_approval",), "reject": ("pending_approval",), "undo": ("undo_window",)}
        if a.status not in allowed.get(decision, ()):
            raise ValueError(f"cannot {decision} an item in status {a.status}")
        a.status = {"approve": "approved", "reject": "rejected", "undo": "undone"}[decision]
        a.decided_by, a.updated_at = actor, _now()
        s.commit()
        out = _dict(a)
        run_of_item = a.run_id
    from .. import ledger
    outcome = None
    if decision == "approve" and (out.get("payload") or {}).get("candidate_id"):
        from sqlalchemy import select as _sel
        from ..features.impact import outcome_of
        from ..models import Projection
        with SessionLocal() as s2:
            pr = s2.scalar(_sel(Projection).where(Projection.run_id == run_of_item, Projection.kind == "trip",
                                                  Projection.entity_id == out["payload"].get("trip_id")))
        outcome = outcome_of(pr.payload, out["payload"]["candidate_id"]) if pr else None
    ledger.append(run_of_item, f"automation.{out['status']}", out["rule"], {"id": out["id"], "summary": out["summary"],
                                                                            "outcome": outcome}, actor=actor)
    if decision == "approve" and out["rule"] == "reassign_vehicle":
        p = out["payload"]
        sim.inject({"schema_version": "1.0", "event_id": f"AUTO-{run_id_id}", "event_type": "action.review",
                    "source": "fleetpulse-automation", "entity_id": p["trip_id"], "trip_id": p["trip_id"],
                    "trace_id": f"AUTO-{run_id_id}",
                    "payload": {"request_id": f"auto-{run_id_id}", "candidate_id": p["candidate_id"], "action": "accept",
                                "expected_version": None, "actor_alias": actor}})
    await hub.publish("automation", out)
    _wf(out, out["status"])
    if decision == "approve":
        await _effect(out)
    return out


def list_runs(run_id: str) -> list[dict[str, Any]]:
    with SessionLocal() as s:
        rows = s.scalars(select(AutomationRun).where(AutomationRun.run_id == run_id)
                         .order_by(AutomationRun.id.desc()).limit(200)).all()
        return [_dict(a) for a in rows]
