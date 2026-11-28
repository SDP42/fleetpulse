"""FleetPulse Ops Copilot — an agentic RAG + SQL assistant for dispatchers.

With Anthropic credentials, Claude drives the loop through the SDK tool runner and decides which tools
to call (live trip state, read-only SQL, playbook retrieval, counterfactual replay, evidence packs,
ML health scoring). Without credentials, a deterministic planner calls the same tools so the feature
still works offline. The copilot explains and recommends; it never executes actions.
"""
from __future__ import annotations

import json
import os
import re
from typing import Any

from ..config import settings
from . import tools as T

SYSTEM = f"""You are FleetPulse Copilot, an operations analyst for an urban delivery dispatcher.
You answer from live evidence only: call tools to read trip state, query the database, search the dispatcher
playbook, run counterfactual replays, build evidence packs and check vehicle health. Cite playbook sources as
[source.md › section] and name the event or trip IDs you relied on.
Rules: all data is synthetic; never invent numbers; say when an input is missing or stale; risk R is a review
priority, not a probability; you recommend, the human dispatcher decides; never suggest driving faster.
Keep answers short: a one-line verdict, then at most five bullets.

{T.SCHEMA}"""


ROLES: dict[str, dict] = {
    "dispatcher": {"who": "the delivery dispatcher", "scope": "at-risk deliveries, recovery options, approvals"},
    "supervisor": {"who": "the operations supervisor in the Command center", "scope": "every open issue across domains, what to do first"},
    "driver": {"who": "a van driver (answers must be short, spoken-friendly, safety first; never ask them to read while driving)",
               "scope": "their own next stop, route hazards, battery, handoffs — nothing about other drivers"},
    "customer": {"who": "an end customer waiting for a parcel",
                 "scope": "only their delivery window and options; never reveal driver identity, plates, exact positions or internal risk"},
    "fleet": {"who": "the fleet maintenance manager", "scope": "vehicle health, time-to-failure, anomalies, warranty and service"},
    "energy": {"who": "the EV charging planner", "scope": "battery at arrival, free EVs, chargers, overnight charging cost and carbon"},
    "safety": {"who": "the safety reviewer", "scope": "driving events in context, fair scores, coaching — never punitive conclusions"},
    "city": {"who": "a city traffic control room", "scope": "crowd-sensed flooding, live weather and air quality, hotspots"},
}


def _role_system(role: str) -> str:
    r = ROLES.get(role, ROLES["dispatcher"])
    return SYSTEM + f"\n\nYou are speaking with {r['who']}. Stay within: {r['scope']}. Decline politely outside it."


def _has_credentials() -> bool:
    return bool(settings.anthropic_api_key or os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"))


def _claude(question: str, history: list[dict], role: str = "dispatcher") -> dict[str, Any]:
    import anthropic
    from anthropic import beta_tool

    @beta_tool
    def run_sql(query: str) -> str:
        """Run one read-only SQLite SELECT over FleetPulse history (schema in the system prompt).

        Args:
            query: A single SELECT or WITH statement. Filter by run_id for the current run.
        """
        return T.run_sql(query)

    @beta_tool
    def fleet_overview() -> str:
        """Current run: every active trip with ETA, deadline, lateness, risk R and band, plus open cases."""
        return T.fleet_overview()

    @beta_tool
    def trip_details(trip_id: str) -> str:
        """Full live state of one trip: ETA breakdown, six risk components, reason codes and ranked candidates.

        Args:
            trip_id: Trip identifier such as TR-09.
        """
        return T.trip_details(trip_id)

    @beta_tool
    def search_playbook(query: str) -> str:
        """Search the dispatcher playbook (SLA, energy reserve, health, bays, safety, monsoon SOPs).

        Args:
            query: Natural-language question about policy or procedure.
        """
        return T.search_playbook(query)

    @beta_tool
    def what_if(trip_id: str, decision_minute: float = 5.0) -> str:
        """Counterfactual replay of the seeded scenario: waiting vs each feasible action, and decision timing.

        Args:
            trip_id: Trip identifier such as TR-09.
            decision_minute: Minutes after 10:00 IST when the decision is taken (0.5 to 6.8).
        """
        return T.what_if(trip_id, decision_minute)

    @beta_tool
    def evidence_pack(trip_id: str) -> str:
        """SLA dispute evidence pack: delay minutes attributed to road, consignee site or carrier, with event IDs.

        Args:
            trip_id: Trip identifier such as TR-09.
        """
        return T.evidence_pack(trip_id)

    @beta_tool
    def vehicle_health(vehicle_id: str) -> str:
        """Rule-based health flags, IsolationForest anomaly score and warranty pre-assessment for a vehicle.

        Args:
            vehicle_id: Vehicle identifier such as V-03 or EV-07.
        """
        return T.vehicle_health(vehicle_id)

    @beta_tool
    def public_chargers(vehicle_id: str) -> str:
        """Nearest public EV chargers to a vehicle from OpenStreetMap (ODbL); locations only, not live availability.

        Args:
            vehicle_id: Vehicle identifier such as EV-07.
        """
        return T.public_chargers(vehicle_id)

    client = anthropic.Anthropic(api_key=settings.anthropic_api_key or None)
    messages = [*history[-8:], {"role": "user", "content": question}]
    runner = client.beta.messages.tool_runner(
        model=settings.anthropic_model,
        max_tokens=16000,
        system=_role_system(role),
        tools=[run_sql, fleet_overview, trip_details, search_playbook, what_if, evidence_pack, vehicle_health,
               public_chargers],
        messages=messages,
        output_config={"effort": "medium"},
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
    )
    trace: list[dict] = []
    final = None
    for message in runner:
        final = message
        for block in message.content:
            if block.type == "tool_use":
                trace.append({"tool": block.name, "input": block.input})
    if final is None:
        return {"answer": "No response.", "trace": trace, "engine": "claude"}
    if final.stop_reason == "refusal":
        return {"answer": "The model declined this request.", "trace": trace, "engine": f"claude:{final.model}"}
    text = "\n".join(b.text for b in final.content if b.type == "text").strip()
    return {"answer": text or "(no text)", "trace": trace, "engine": f"claude:{final.model}",
            "stop_reason": final.stop_reason}


# ---------------------------------------------------------------------- offline planner
def _ids(q: str, prefix: str) -> list[str]:
    return [m.upper() for m in re.findall(rf"\b{prefix}-?\d+\b", q, re.I)]


def _norm(x: str) -> str:
    return re.sub(r"([A-Za-z]+)-?(\d+)", lambda m: f"{m.group(1).upper()}-{m.group(2)}", x)


def _offline(question: str) -> dict[str, Any]:
    q = question.lower()
    trace: list[dict] = []

    def call(name: str, **kw):
        trace.append({"tool": name, "input": kw})
        return json.loads(T.REGISTRY[name](**kw))

    trips = [_norm(t) for t in _ids(question, "TR")]
    if not trips and _ids(question, "DL"):
        from fleetpulse_processor.reference import TRIPS as _T
        dl = {v["delivery_id"]: k for k, v in _T.items()}
        trips = [dl.get(_norm(d), "TR-09") for d in _ids(question, "DL")]
    vehicles = [_norm(v) for v in re.findall(r"\b(?:EV|V|DV|CG)-?\d+\b", question, re.I)]
    lines: list[str] = []
    cites: list[dict] = []

    if any(w in q for w in ("what if", "what-if", "counterfactual", "earlier", "had we", "if we")):
        tid = trips[0] if trips else "TR-09"
        minute = float(m.group(1)) if (m := re.search(r"(\d+(?:\.\d+)?)\s*min", q)) else 5.0
        r = call("what_if", trip_id=tid, decision_minute=minute)
        b = r.get("best") or {}
        lines.append(f"**Waiting** leaves {tid} {r['baseline']['lateness_min']} min late. "
                     f"**Best option at 10:0{int(minute)}**: `{b.get('candidate')}` → {b.get('lateness_min')} min late "
                     f"(saves {r.get('minutes_saved')} min).")
        for t in r.get("decision_timing", []):
            lines.append(f"- decide at {t['clock']}: {'+' + str(t['lateness_min']) + ' min' if t['feasible'] and t['lateness_min'] else 'on time' if t['feasible'] else 'not feasible'}")
        lines.append(f"_{r['disclaimer']}_")
    elif any(w in q for w in ("penalty", "dispute", "sla", "blame", "attribut")):
        tid = trips[0] if trips else "TR-09"
        p = call("evidence_pack", trip_id=tid)
        cites = call("search_playbook", query="penalty attribution road congestion consignee carrier")
        lines.append(f"**{p.get('delivery_id')}** projected {p.get('lateness_min')} min late. {p.get('penalty_recommendation')}")
        for ln in p.get("delay_attribution", []):
            lines.append(f"- {ln['minutes']} min · {ln['party']} — {ln['detail']} (events {', '.join(ln['evidence'][:3]) or '—'})")
        lines.append(f"- Sealed: sha256 `{p['integrity']['digest'][:16]}…`")
    elif vehicles and any(w in q for w in ("health", "anomal", "warranty", "fault", "safe", "backup", "temperature")) or "anomal" in q:
        for vid in vehicles or ["V-03", "EV-07"]:
            h = call("vehicle_health", vehicle_id=vid)
            ml = h.get("ml", {})
            lines.append(f"**{vid}** · rule H={h.get('rule_health_H')} {('CRITICAL ' if h.get('critical') else '')}"
                         f"{', '.join(h.get('rule_reasons') or []) or 'no rule flags'} · ML anomaly "
                         f"{ml.get('anomaly_score', 'n/a')} {'(flagged)' if ml.get('flagged') else ''} · warranty: {h.get('warranty_preassessment')}")
        cites = call("search_playbook", query="backup eligibility vehicle health exclusion")
    elif any(w in q for w in ("how many", "count", "list", "sql", "rejected", "dead letter", "events")):
        if "reject" in q or "dead" in q:
            sql = ("SELECT json_extract(payload,'$.error_code') AS code, COUNT(*) AS n FROM event_log "
                   f"WHERE topic='rejected.v1' AND run_id='{T.sim.run_id}' GROUP BY code")
        elif "alert" in q or "case" in q:
            sql = f"SELECT alert_id, trip_id, status, severity, round(score,1) AS score FROM alert WHERE run_id='{T.sim.run_id}'"
        else:
            sql = f"SELECT topic, COUNT(*) AS n FROM event_log WHERE run_id='{T.sim.run_id}' GROUP BY topic ORDER BY n DESC"
        r = call("run_sql", query=sql)
        lines.append(f"`{sql}`")
        lines += [f"- {row}" for row in r.get("rows", [])] or ["- (no rows yet)"]
    else:
        tid = trips[0] if trips else None
        if not tid:
            ov = call("fleet_overview")
            tid = ov["trips"][0]["trip_id"] if ov.get("trips") else "TR-09"
            lines.append(f"Run {ov['run_id']} at {ov['clock_ist']} IST — highest priority: **{tid}**.")
        t = call("trip_details", trip_id=tid)
        if "error" in t:
            return {"answer": t["error"], "trace": trace, "engine": "offline-planner"}
        r = t["risk"]
        top = next((c for c in t["candidates"] if c.get("rank") == 1), None)
        lines.append(f"**{t['delivery_id']} ({tid}) — R {r['R']} ({r['band']})**, ETA {t['eta'][11:16]}Z vs due "
                     f"{t['deadline'][11:16]}Z, {'+' + str(t['lateness_min']) + ' min late' if t['lateness_min'] > 0 else str(t['slack_min']) + ' min slack'}.")
        drivers = sorted(((k, v * r['weights'].get(k, 0)) for k, v in r['components'].items() if v), key=lambda x: -x[1])[:3]
        names = {"D": "deadline pressure", "H": "vehicle health", "E": "energy deficit", "C": "congestion", "L": "bay wait", "S": "safety pattern"}
        lines.append("- Main drivers: " + ", ".join(f"{names[k]} ({100 * c:.0f} pts)" for k, c in drivers))
        lines.append(f"- Reason codes: {', '.join(t['reason_codes']) or 'none'}")
        if top:
            lines.append(f"- Recommended for review: **{top['label']}** → ETA {top['eta'][11:16]}Z ({'on time' if top['lateness_min'] <= 0 else '+' + str(top['lateness_min']) + ' min'})")
        rej = [c for c in t["candidates"] if not c["feasible"]][:3]
        if rej:
            lines.append("- Rejected: " + "; ".join(f"{c['candidate_id']} ({', '.join(c['rejected_reasons'])})" for c in rej))
        cites = call("search_playbook", query=" ".join(t["reason_codes"]).replace("_", " ").lower() or question)
    for c in cites[:2]:
        lines.append(f"> {c['text'][:220]}… [{c['source']} › {c['section']}]")
    return {"answer": "\n".join(lines), "trace": trace, "engine": "offline-planner (no LLM credentials)"}


def _role_offline(question: str, role: str) -> dict[str, Any] | None:
    """Deterministic role-scoped answers from live state when no LLM is configured."""
    from ..simulator import sim
    q = question.lower()
    vid = next(iter(re.findall(r"\b(?:EV|V|DV|CG)-?\d+\b", question, re.I)), None)
    vid = _norm(vid) if vid else None
    lines: list[str] = []
    if role == "driver":
        from ..routers.field import driver_view
        d = driver_view(vid or "EV-07")
        a = d["assignment"]
        if a:
            lines.append(f"Next stop {a['customer']} ({a['bay']}), ETA {a['eta']} — due {a['due']}" + (f", about {a['late_min']} min late." if a["late_min"] > 0 else ", on time."))
        else:
            lines.append("No active delivery right now.")
        if d["battery"]["soc_pct"] is not None:
            lines.append(f"Battery {d['battery']['soc_pct']:.0f}%.")
        if d["hazards_on_route"]:
            lines.append("Hazard ahead: " + ", ".join(d["hazards_on_route"]) + ". Take the suggested detour.")
        for h in d["handoffs"]:
            lines.append(f"Handoff: {h['role']} ({h['from']} → {h['to']}).")
        for j in d.get("new_jobs", []):
            lines.append(f"New job from dispatch: {j['place']} {j.get('window') or ''}.")
        lines.append("Stay safe — speak a report any time, no need to type.")
        return {"answer": " ".join(lines), "trace": [{"tool": "driver_view", "input": {"vehicle_id": d["vehicle_id"]}}], "engine": "role:driver offline"}
    if role == "customer":
        return {"answer": "I can help with your delivery window and options. Open your tracking link to see the live window, "
                          "pick a new slot, or choose where we leave the parcel. For privacy I can't share driver or vehicle details.",
                "trace": [], "engine": "role:customer offline"}
    if role == "fleet":
        from ..db import SessionLocal
        from ..features import maintenance
        with SessionLocal() as db:
            prog = maintenance.prognosis(db, sim.run_id)
        bad = sorted([p for p in prog if (p.get("temperature") or {}).get("minutes_to_critical") is not None],
                     key=lambda p: p["temperature"]["minutes_to_critical"])[:5]
        lines.append(f"{sum(p['recommended_action'] == 'pull from service now' for p in prog)} of {len(prog)} vans should be pulled now.")
        lines += [f"- {p['vehicle_id']}: {p['temperature']['signal']} {p['temperature']['current']:.0f}, critical in ~{p['temperature']['minutes_to_critical']:.0f} min → {p['recommended_action']}" for p in bad]
        return {"answer": "\n".join(lines), "trace": [{"tool": "maintenance.prognosis", "input": {}}], "engine": "role:fleet offline"}
    if role == "energy":
        from ..routers.ops import free_evs
        low = [t for t in sim.processor.trips.values() if t.get("vehicle_id", "").startswith("EV")]
        f = free_evs(19.0596, 72.8295, 8.0)
        free = [v for v in f["vehicles"] if v["available"]]
        lines.append(f"{len(free)} electric vans are free right now; nearest to Bandra: " + ", ".join(f"{v['vehicle_id']} ({v['soc_pct']:.0f}%)" for v in free[:3]) + ".")
        lines.append(f"{len(low)} EV deliveries active. Open Energy for arrival battery vs reserve and the overnight plan.")
        return {"answer": "\n".join(lines), "trace": [{"tool": "free_evs", "input": {}}], "engine": "role:energy offline"}
    if role == "city":
        hz = sim.processor.hazards.active
        wx = (getattr(sim.processor, "context", {}) or {}).get("weather") or {}
        lines.append(f"{len(hz)} crowd-sensed flooding hotspot(s) active" + (": " + ", ".join(h.get("name", k) for k, h in hz.items()) if hz else "") + ".")
        if wx:
            lines.append(f"Live: {wx.get('temperature_c')}°C (feels {wx.get('apparent_c')}°C), rain {wx.get('rain_mm_h')} mm/h, US AQI {wx.get('us_aqi')} (Open-Meteo).")
        return {"answer": "\n".join(lines), "trace": [{"tool": "hazards", "input": {}}], "engine": "role:city offline"}
    if role == "safety":
        evs = [(k, len(v.get("driving", []))) for k, v in sim.processor.vehicles.items() if v.get("driving")]
        evs.sort(key=lambda x: -x[1])
        lines.append("Driving events this run (context matters — congestion and rain explain many harsh brakes):")
        lines += [f"- {k}: {n} events" for k, n in evs[:5]] or ["- none yet"]
        return {"answer": "\n".join(lines), "trace": [{"tool": "driving_events", "input": {}}], "engine": "role:safety offline"}
    return None


def ask(question: str, history: list[dict] | None = None, role: str = "dispatcher") -> dict[str, Any]:
    if _has_credentials():
        import anthropic
        try:
            return _claude(question, history or [], role)
        except (anthropic.APIStatusError, anthropic.APIConnectionError) as e:  # auth/rate/network → visible offline fallback
            out = _understood(question, role)
            out["engine"] += f" (Claude unavailable: {type(e).__name__})"
            return out
    return _understood(question, role)


def _understood(question: str, role: str) -> dict[str, Any]:
    """Offline path: the intent engine first (handles rephrasing, typos, Hinglish); the legacy planner only if it fails."""
    from . import intents
    try:
        out = intents.answer(question, role)
        if out:
            return out
    except Exception:
        pass
    return _role_offline(question, role) or _offline(question)
