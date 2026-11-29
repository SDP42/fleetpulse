"""Offline understanding for the role assistant: intent matching that survives rephrasing, typos and Hinglish.

Every intent has a set of example utterances. A question is scored against each intent with three signals:
  * semantic   cosine of bge-small-en-v1.5 sentence embeddings (the same fastembed model the playbook RAG uses)
  * lexical    token overlap after synonym folding ("gaadi", "truck", "lorry" → vehicle; "behind", "delayed" → late)
  * fuzzy      typo-tolerant token matching (difflib) so "delievry" still reads as delivery
plus entity boosts (a trip, delivery or vehicle ID in the question). The best intent answers from live state; below a
confidence floor the assistant says what it understood and offers the closest questions instead of guessing.
Everything here is read-only: the assistant explains and recommends, it never acts.
"""
from __future__ import annotations

import difflib
import json
import re
from functools import lru_cache
from typing import Any, Callable

# ---------------------------------------------------------------------------- normalisation
SYN = {
    "vehicle": "van vans truck trucks lorry vehicle vehicles gaadi gadi tempo cab fleet unit",
    "late": "late delay delayed delays behind overdue slow slipping slip miss missing lagging tardy der",
    "delivery": "delivery deliveries parcel parcels order orders package packages shipment drop drops consignment",
    "battery": "battery charge charged soc juice power range kwh",
    "charger": "charger chargers charging station stations plug socket cpo",
    "risk": "risk risky danger dangerous problem problems trouble issue issues worst critical urgent",
    "fix": "fix fixes do action actions recommend recommendation suggest suggestion resolve handle solution option options",
    "why": "why reason reasons cause causes because explain explanation kyun kyon",
    "when": "when eta arrive arrival arriving time reach kab",
    "flood": "flood flooding flooded waterlogging waterlogged water paani pani rain submerged",
    "health": "health healthy broken breakdown fault faults overheating overheat temperature hot engine vibration service maintenance repair",
    "bay": "bay bays dock docks loading unloading yard slot slots",
    "safety": "safety harsh braking brake brakes speeding driver drivers aggressive",
    "pipeline": "pipeline condense kafka stream streaming topic topics transform transforms connector connectors",
    "quality": "quality rejected reject rejects dead letter deadletter malformed invalid bad schema drift",
    "tamper": "tamper tampered proof notary ledger audit integrity hash merkle verify verified trust",
    "weather": "weather temperature hot heat humid aqi air pollution smog",
    "free": "free available idle spare unused",
    "count": "how many count number total",
}
_FOLD = {w: k for k, ws in SYN.items() for w in ws.split()}
STOP = set("a an the is are was were be been of to in on for at by with and or it its this that these those my me i we you your our "
           "please can could would should will do does did any some there what which who whom whose how right now just tell show give "
           "about from into hai ka ki ke ko kya hain ho".split())


def tokens(text: str) -> list[str]:
    words = re.findall(r"[a-z0-9]+(?:-[0-9]+)?", text.lower())
    out = []
    for w in words:
        if w in STOP:
            continue
        out.append(_FOLD.get(w, w))
    return out


def _fuzzy_fold(tok: str, vocab: set[str]) -> str:
    if tok in vocab or len(tok) < 4:
        return tok
    m = difflib.get_close_matches(tok, vocab, n=1, cutoff=0.82)
    return m[0] if m else tok


# ---------------------------------------------------------------------------- live data helpers
def _db():
    from ..db import SessionLocal
    return SessionLocal()


def _fleet() -> dict:
    from ..routers.api import fleet
    with _db() as db:
        return fleet("current", db)


def _trip(trips: list[dict], ent: dict) -> dict | None:
    if ent.get("trip"):
        return next((t for t in trips if t["trip_id"] == ent["trip"]), None)
    if ent.get("delivery"):
        return next((t for t in trips if t["delivery_id"] == ent["delivery"]), None)
    if ent.get("vehicle"):
        return next((t for t in trips if t["vehicle_id"] == ent["vehicle"]), None)
    return None


def _hm(iso: str | None) -> str:
    if not iso:
        return "--"
    from datetime import datetime, timedelta, timezone
    d = datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(timezone(timedelta(hours=5, minutes=30)))
    return d.strftime("%H:%M")


FACTOR = {"D": "deadline pressure", "H": "vehicle health", "E": "energy deficit", "C": "congestion", "L": "loading-bay wait", "S": "safety pattern"}


def _drivers(t: dict, n: int = 3) -> str:
    r = t["risk"]
    d = sorted(((k, (v or 0) * r["weights"].get(k, 0)) for k, v in r["components"].items() if v), key=lambda x: -x[1])[:n]
    return ", ".join(f"{FACTOR[k]} ({100 * c:.0f} pts)" for k, c in d) or "no single factor stands out"


def _late(t: dict) -> str:
    return f"+{round(t['lateness_min'])} min late" if t["lateness_min"] > 0 else f"{round(-t['lateness_min'])} min early" if t["lateness_min"] < -0.5 else "on time"


def _best(t: dict) -> dict | None:
    return next((c for c in t.get("candidates", []) if c.get("rank") == 1 and c.get("feasible")), None) or next((c for c in t.get("candidates", []) if c.get("feasible")), None)


# ---------------------------------------------------------------------------- handlers
Answer = dict[str, Any]


def h_top_risk(ent: dict, q: str) -> Answer:
    f = _fleet()
    trips = sorted(f["trips"], key=lambda t: -t["risk"]["R"])
    if not trips:
        return {"text": "No live deliveries yet. The simulator is starting a run."}
    t = trips[0]
    b = _best(t)
    lines = [f"**{t['delivery_id']}** on {t['vehicle_id']} is the most at risk: R {t['risk']['R']:.0f} ({t['risk']['band']}), ETA {_hm(t['eta'])} against {_hm(t['deadline'])}, {_late(t)}.",
             f"- Why: {_drivers(t)}."]
    if b:
        lines.append(f"- Do this: review **{b['label']}**, which lands {('on time' if b['lateness_min'] <= 0 else '+' + str(round(b['lateness_min'])) + ' min')}.")
    nxt = [x for x in trips[1:4] if x["risk"]["R"] >= 35]
    if nxt:
        lines.append("- Next in line: " + ", ".join(f"{x['delivery_id']} (R {x['risk']['R']:.0f})" for x in nxt) + ".")
    return {"text": "\n".join(lines), "followups": [f"Why is {t['delivery_id']} late?", f"What if we acted 3 minutes earlier on {t['trip_id']}?", "How many deliveries are late?"], "link": f"/ops?trip={t['trip_id']}"}


def h_trip_why(ent: dict, q: str) -> Answer:
    f = _fleet()
    t = _trip(f["trips"], ent) or max(f["trips"], key=lambda x: x["risk"]["R"], default=None)
    if not t:
        return {"text": "I could not find that delivery in this run."}
    codes = ", ".join(c.replace("_", " ").lower() for c in t["reason_codes"]) or "none"
    bd = t.get("breakdown_min") or {}
    parts = ", ".join(f"{k.replace('_', ' ')} {v:.0f} min" for k, v in bd.items() if v)
    lines = [f"**{t['delivery_id']}** ({t['trip_id']}, {t['vehicle_id']}) is {_late(t)}: ETA {_hm(t['eta'])}, promised {_hm(t['deadline'])}.",
             f"- Risk R {t['risk']['R']:.0f} is driven by {_drivers(t)}.",
             f"- Reason codes: {codes}."]
    if parts:
        lines.append(f"- Time budget to the drop: {parts}.")
    return {"text": "\n".join(lines), "followups": [f"What should I do about {t['delivery_id']}?", f"When will {t['delivery_id']} arrive?", "How is the risk score computed?"], "link": f"/ops?trip={t['trip_id']}"}


def h_trip_eta(ent: dict, q: str) -> Answer:
    f = _fleet()
    t = _trip(f["trips"], ent)
    if not t:
        late = sorted(f["trips"], key=lambda x: -x["lateness_min"])[:3]
        return {"text": "Tell me which delivery (for example DL-17). The latest right now: " + ", ".join(f"{x['delivery_id']} ETA {_hm(x['eta'])} ({_late(x)})" for x in late) + ".",
                "followups": [f"When will {late[0]['delivery_id']} arrive?" if late else "When will DL-17 arrive?"]}
    lo, hi = (t.get("eta_interval") or [t["eta"], t["eta"]])
    return {"text": f"**{t['delivery_id']}** arrives around **{_hm(t['eta'])}** (window {_hm(lo)} to {_hm(hi)}), promised {_hm(t['deadline'])}: {_late(t)}. {t.get('remaining_km', 0):.1f} km to go on {t['vehicle_id']}.",
            "followups": [f"Why is {t['delivery_id']} late?", f"What should I do about {t['delivery_id']}?"], "link": f"/ops?trip={t['trip_id']}"}


def h_recommend(ent: dict, q: str) -> Answer:
    f = _fleet()
    t = _trip(f["trips"], ent) or max(f["trips"], key=lambda x: x["risk"]["R"], default=None)
    if not t:
        return {"text": "No live deliveries to act on yet."}
    feas = [c for c in t.get("candidates", []) if c.get("feasible")][:3]
    rej = [c for c in t.get("candidates", []) if not c.get("feasible")][:2]
    lines = [f"Options for **{t['delivery_id']}** ({_late(t)}), ranked, every one passed the hard constraints:"]
    for c in feas:
        knock = (c.get("cascade") or {}).get("note")
        lines.append(f"- **{c['label']}**: ETA {_hm(c['eta'])}, {('on time' if c['lateness_min'] <= 0 else '+' + str(round(c['lateness_min'])) + ' min')}, +{c.get('extra_km', 0)} km" + (f"; {knock}" if knock else ""))
    for c in rej:
        lines.append(f"- Ruled out {c['label']}: {', '.join(r.replace('_', ' ').lower() for r in c.get('rejected_reasons', []))}")
    lines.append("Approve it in Dispatch; the decision goes back through Condense as an event.")
    return {"text": "\n".join(lines), "followups": [f"What if we acted 3 minutes earlier on {t['trip_id']}?", f"Why is {t['delivery_id']} late?"], "link": f"/ops?trip={t['trip_id']}"}


def h_what_if(ent: dict, q: str) -> Answer:
    from . import tools as T
    tid = ent.get("trip") or (_trip(_fleet()["trips"], ent) or {}).get("trip_id") or "TR-09"
    minute = float(ent.get("minutes") or 5)
    r = json.loads(T.what_if(tid, minute))
    if "error" in r:
        return {"text": r["error"]}
    b = r.get("best") or {}
    lines = [f"Waiting leaves {tid} **{r['baseline']['lateness_min']} min late**. Deciding at minute {minute:g}, the best option `{b.get('candidate')}` gives {b.get('lateness_min')} min late, saving {r.get('minutes_saved')} min."]
    for x in r.get("decision_timing", [])[:5]:
        lines.append(f"- decide at {x['clock']}: {'+' + str(x['lateness_min']) + ' min' if x['feasible'] and x['lateness_min'] else 'on time' if x['feasible'] else 'not feasible'}")
    lines.append(f"_{r.get('disclaimer', 'Counterfactual on the replayed stream.')}_")
    return {"text": "\n".join(lines), "followups": ["Which delivery is most at risk?", "How is the risk score computed?"]}


def h_late_count(ent: dict, q: str) -> Answer:
    f = _fleet()
    trips = f["trips"]
    late = [t for t in trips if t["lateness_min"] > 0]
    on = 100 * (1 - len(late) / max(1, len(trips)))
    worst = sorted(late, key=lambda t: -t["lateness_min"])[:3]
    txt = f"**{len(late)} of {len(trips)}** live deliveries are projected late ({on:.0f}% on time)."
    if worst:
        txt += " Worst: " + ", ".join(f"{t['delivery_id']} {_late(t)}" for t in worst) + "."
    return {"text": txt, "followups": ["Which delivery is most at risk?", "Why are deliveries late overall?"], "link": "/insights"}


def h_causes(ent: dict, q: str) -> Answer:
    f = _fleet()
    from collections import Counter
    c = Counter(code for t in f["trips"] for code in t["reason_codes"] if code != "LATE")
    if not c:
        return {"text": "No delivery carries a risk reason right now."}
    return {"text": "What is pushing deliveries late this run:\n" + "\n".join(f"- {k.replace('_', ' ').lower()}: {n} deliveries" for k, n in c.most_common(6)),
            "followups": ["Which hub is worst?", "Which delivery is most at risk?"], "link": "/insights"}


def h_hub(ent: dict, q: str) -> Answer:
    f = _fleet()
    from collections import defaultdict
    by = defaultdict(lambda: [0, 0])
    for t in f["trips"]:
        h = (re.match(r"H-([A-Z]+)", t.get("zone_id") or "") or [None, "other"])[1]
        by[h][0] += 1
        by[h][1] += t["lateness_min"] > 0
    rows = sorted(by.items(), key=lambda kv: -(kv[1][1] / max(1, kv[1][0])))
    return {"text": "On-time by hub (worst first):\n" + "\n".join(f"- {h}: {n - l} of {n} on time" for h, (n, l) in rows[:8]), "followups": ["Which bay is free next?", "Why are deliveries late overall?"], "link": "/insights"}


def h_vehicle_health(ent: dict, q: str) -> Answer:
    from . import tools as T
    vid = ent.get("vehicle")
    if not vid:
        return h_pull_list(ent, q)
    h = json.loads(T.vehicle_health(vid))
    ml = h.get("ml", {})
    return {"text": f"**{vid}**: rule health H={h.get('rule_health_H')} {'(CRITICAL) ' if h.get('critical') else ''}"
                    f"{', '.join(h.get('rule_reasons') or []) or 'no rule flags'}; ML anomaly score {ml.get('anomaly_score', 'n/a')}{' (flagged)' if ml.get('flagged') else ''}; warranty pre-assessment: {h.get('warranty_preassessment')}.",
            "followups": ["Which vans should be pulled from service?", f"How much battery does {vid} have?"], "link": "/fleet"}


def h_pull_list(ent: dict, q: str) -> Answer:
    from ..features import maintenance
    from ..simulator import sim
    with _db() as db:
        prog = maintenance.prognosis(db, sim.run_id)
    pull = [p for p in prog if p.get("recommended_action") == "pull from service now"]
    soon = sorted([p for p in prog if (p.get("temperature") or {}).get("minutes_to_critical") is not None], key=lambda p: p["temperature"]["minutes_to_critical"])[:5]
    lines = [f"**{len(pull)} of {len(prog)}** vans should be pulled from service now."]
    lines += [f"- {p['vehicle_id']}: {p['temperature']['signal'].replace('_', ' ')} {p['temperature']['current']:.0f}, critical in about {p['temperature']['minutes_to_critical']:.0f} min ({p['recommended_action']})" for p in soon]
    return {"text": "\n".join(lines), "followups": [f"Is {soon[0]['vehicle_id']} safe to drive?" if soon else "Is V-03 safe to drive?", "Which delivery is most at risk?"], "link": "/fleet"}


def h_battery(ent: dict, q: str) -> Answer:
    f = _fleet()
    vid = ent.get("vehicle")
    if vid:
        v = next((x for x in f["vehicles"] if x["vehicle_id"] == vid), None)
        t = next((x for x in f["trips"] if x["vehicle_id"] == vid), None)
        if not v:
            return {"text": f"I do not see {vid} in this run."}
        if v.get("soc_pct") is None:
            return {"text": f"{vid} is not electric ({v.get('type')}), so there is no battery reading to report."}
        extra = f" It should arrive with {t['arrival_soc_pct']:.0f}% against a {t['reserve_pct']:.0f}% reserve." if t and t.get("arrival_soc_pct") is not None else ""
        return {"text": f"**{vid}** is at **{v['soc_pct']:.0f}%**.{extra}", "followups": ["Which EVs arrive below reserve?", "Which EVs are free right now?"], "link": "/energy"}
    low = sorted([t for t in f["trips"] if t.get("arrival_soc_pct") is not None and t["arrival_soc_pct"] < t.get("reserve_pct", 10) + 5], key=lambda t: t["arrival_soc_pct"])
    if not low:
        return {"text": "Every EV on a delivery arrives above its reserve with margin.", "link": "/energy"}
    return {"text": "EVs arriving at or near reserve:\n" + "\n".join(f"- {t['vehicle_id']} on {t['delivery_id']}: {t['arrival_soc_pct']:.1f}% vs reserve {t['reserve_pct']:.0f}%" for t in low[:6]),
            "followups": ["Which EVs are free right now?", "Where is the nearest charger?"], "link": "/energy"}


def h_free_evs(ent: dict, q: str) -> Answer:
    from ..routers.ops import free_evs
    f = free_evs(19.0596, 72.8295, 8.0)
    free = [v for v in f["vehicles"] if v["available"]]
    return {"text": f"**{len(free)}** electric vans are free right now. Nearest to Bandra: " + ", ".join(f"{v['vehicle_id']} ({v['soc_pct']:.0f}%)" for v in free[:4]) + ".",
            "followups": ["Which EVs arrive below reserve?", "Which delivery is most at risk?"], "link": "/energy"}


def h_chargers(ent: dict, q: str) -> Answer:
    from ..routers.ops import charger_truth
    d = charger_truth()
    st = d.get("stations") or d.get("items") or []
    if not st:
        return {"text": "No charger observations yet in this run.", "link": "/energy"}
    lines = ["Chargers, judged by the fleet's own sessions:"]
    for s in st[:6]:
        flag = "ghost (do not route)" if s.get("ghost") else "derated" if s.get("derated") else "trustworthy"
        lines.append(f"- {s.get('station_id')}: reliability {s.get('reliability_score', '--')}, {flag}")
    return {"text": "\n".join(lines), "followups": ["Which EVs arrive below reserve?"], "link": "/energy"}


def h_flood(ent: dict, q: str) -> Answer:
    from ..simulator import sim
    hz = sim.processor.hazards.active
    wx = (getattr(sim.processor, "context", {}) or {}).get("weather") or {}
    txt = f"**{len(hz)}** crowd-sensed flooding hotspot(s) active" + (": " + ", ".join(h.get("name", k) for k, h in hz.items()) if hz else "") + "."
    if wx.get("rain_mm_h") is not None:
        txt += f" Live rain {wx.get('rain_mm_h')} mm/h (Open-Meteo)."
    return {"text": txt + " Routes through an active cell are re-planned automatically.", "followups": ["What is the weather now?", "Which deliveries are affected?"], "link": "/city"}


def h_weather(ent: dict, q: str) -> Answer:
    from ..routers.city import city_live
    c = city_live()
    w, a = c.get("weather") or {}, c.get("air") or {}
    return {"text": f"Mumbai now: **{w.get('temperature_c', '--')} °C** (feels {w.get('apparent_c', '--')} °C), rain {w.get('rain_mm_h', 0)} mm/h, wind {w.get('wind_kmh', '--')} km/h; US AQI **{a.get('us_aqi', '--')}**, PM2.5 {a.get('pm2_5', '--')}. Source: Open-Meteo (live).",
            "followups": ["Is there flooding right now?"], "link": "/city"}


def h_bays(ent: dict, q: str) -> Answer:
    from ..routers.ops import yard_board
    b = yard_board()
    busy = [(h["name"], x) for h in b["hubs"] for x in h["bays"] if x["occupied"]]
    free = [(h["name"], x) for h in b["hubs"] for x in h["bays"] if not x["occupied"] and not x["held"]]
    lines = [f"**{len(free)}** bays are free and {len(busy)} occupied across {len(b['hubs'])} hubs."]
    worst = sorted(busy, key=lambda p: -(p[1].get("wait_min") or 0))[:3]
    if worst:
        lines.append("- Longest waits: " + ", ".join(f"{x['zone_id']} ({n}) {x['wait_min']} min" for n, x in worst) + ".")
    if free:
        lines.append("- Free now: " + ", ".join(x["zone_id"] for _, x in free[:6]) + ". Hold one from the Yard timeline.")
    return {"text": "\n".join(lines), "followups": ["Which hub is worst?", "Which delivery is most at risk?"], "link": "/yard"}


def h_safety(ent: dict, q: str) -> Answer:
    from ..simulator import sim
    evs = sorted(((k, len(v.get("driving", []))) for k, v in sim.processor.vehicles.items() if v.get("driving")), key=lambda x: -x[1])
    if not evs:
        return {"text": "No harsh-driving events recorded in this run yet.", "link": "/safety"}
    return {"text": "Harsh-driving events this run (context matters: congestion and rain explain many hard brakes):\n" + "\n".join(f"- {k}: {n} events" for k, n in evs[:5]),
            "followups": ["Is the risk score fair to drivers?", "Which delivery is most at risk?"], "link": "/safety"}


def h_driver_next(ent: dict, q: str) -> Answer:
    from ..routers.field import driver_view
    d = driver_view(ent.get("vehicle") or "EV-07")
    a = d["assignment"]
    if not a:
        return {"text": f"{d['vehicle_id']} has no active delivery right now."}
    txt = f"Next stop for {d['vehicle_id']}: **{a['customer']}** ({a['bay']}), ETA {a['eta']}, due {a['due']}" + (f", about {a['late_min']} min late." if a["late_min"] > 0 else ", on time.")
    if d["hazards_on_route"]:
        txt += " Hazard ahead: " + ", ".join(d["hazards_on_route"]) + "."
    if d["battery"]["soc_pct"] is not None:
        txt += f" Battery {d['battery']['soc_pct']:.0f}%."
    return {"text": txt, "followups": ["Any hazards on my route?", "How much battery do I have?"], "link": "/driver"}


def h_customer(ent: dict, q: str) -> Answer:
    return {"text": "Your tracking link shows the live arrival window, never a single made-up minute. From it you can pick a new slot or choose a safe drop. For privacy the driver's identity and the van's exact position are never shared.",
            "followups": ["When will my parcel arrive?"], "link": "/track"}


def h_pipeline(ent: dict, q: str) -> Answer:
    from .. import pipeline_status, projector
    s = pipeline_status.status()
    import time
    tf = sorted({k for k, v in projector.pipeline.get("transforms", {}).items() if time.time() - v["at"] < 30})
    return {"text": f"Pipeline: **{s.get('label')}** ({s.get('reason')}).\n- Transforms reporting now: {', '.join(tf) or 'none'}.\n- Topics: 9 of 10 used, team prefix outliers_. Decisions are computed in the fleetpulse-processor transform (stages A to F), not in the app.",
            "followups": ["Is the data tamper-proof?", "How many records were rejected?"], "link": "/flow"}


def h_quality(ent: dict, q: str) -> Answer:
    from .. import stream_ops
    s = stream_ops.store["scorecard"]
    d = list(stream_ops.store["drifts"])[:3]
    if not s:
        return {"text": "The quality transform has not published a scorecard yet (every 10 s).", "link": "/quality"}
    txt = f"Pipeline health **{s.get('overall_health', '--')}**: {s['rejected_total']} of {s['inputs_total']} inputs dead-lettered ({(s.get('reject_rate') or 0) * 100:.2f}%)."
    if s["sources"]:
        txt += "\n" + "\n".join(f"- {x['source_event_type']}: {x['rejected_total']} rejected ({', '.join(x['reasons'])})" for x in s["sources"][:4])
    if d:
        txt += "\n- Latest drift: " + d[0]["summary"]
    return {"text": txt, "followups": ["Is the data tamper-proof?", "Is Condense live?"], "link": "/quality"}


def h_tamper(ent: dict, q: str) -> Answer:
    from .. import stream_ops
    from ..routers.api import ledger_verify
    cps = list(stream_ops.store["checkpoints"])
    lv = ledger_verify()
    txt = f"Two independent proofs:\n- **Notary chain** (fleetpulse-notary transform): {len(cps)} Merkle checkpoints sealing {sum(len(c['leaves']) for c in cps)} alerts and partner requests"
    if cps:
        v = stream_ops.verify(cps[0])
        txt += f"; the latest (#{cps[0]['seq']}) {'verifies against the event log' if v['ok'] else 'does NOT verify'}"
    txt += f".\n- **Audit ledger**: hash chain {'intact' if lv.get('valid') else 'BROKEN'} over {lv.get('entries')} entries."
    return {"text": txt, "followups": ["How many records were rejected?", "Is Condense live?"], "link": "/notary"}


def h_automation(ent: dict, q: str) -> Answer:
    from ..routers.automation import runs
    r = runs()
    items = r["items"][:4]
    txt = "Automation this run: " + (", ".join(f"{v} {k.replace('_', ' ')}" for k, v in r["summary"].items()) or "nothing yet") + "."
    if items:
        txt += "\n" + "\n".join(f"- {i.get('rule')}: {i.get('target')} ({i.get('status', '').replace('_', ' ')})" for i in items)
    return {"text": txt, "followups": ["Which delivery is most at risk?"], "link": "/command"}


def h_risk_formula(ent: dict, q: str) -> Answer:
    return {"text": "R = 100 × (0.35 D + 0.20 H + 0.15 E + 0.10 C + 0.10 L + 0.10 S), computed inside the Condense transform for every live trip.\n"
                    "- D deadline pressure, H vehicle health, E energy deficit, C congestion, L loading-bay wait, S safety pattern.\n"
                    "- Missing inputs make R provisional and the weights renormalise; a critical fault bypasses the score.\n"
                    "- Alerts open after 30 s above threshold and resolve after 60 s below, so they do not flap.",
            "followups": ["Which delivery is most at risk?", "Why is DL-17 late?"], "link": "/"}


def h_partners(ent: dict, q: str) -> Answer:
    from .. import clones
    rows = sorted(((n, s.get("received", 0)) for n, s in clones.stats.items()), key=lambda x: -x[1])
    return {"text": "Partner requests routed by the transform this run:\n" + "\n".join(f"- {clones.CLONES[n]['brand']}: {r}" for n, r in rows),
            "followups": ["Is the data tamper-proof?"], "link": "/theatre"}


def h_help(ent: dict, q: str) -> Answer:
    return {"text": "I answer from the live stream. Ask in your own words, for example:\n- which delivery needs attention first, and why\n- when a delivery arrives, or what to do about it\n- which vans need service, battery levels, free EVs and chargers\n- floods, weather and air quality, free loading bays\n- whether Condense is live, rejected records, and whether the data is tamper-proof",
            "followups": ["Which delivery is most at risk?", "Is Condense live?", "Which bay is free next?"]}


def h_greet(ent: dict, q: str) -> Answer:
    return {"text": "Hello. Ask me anything about the live operation; I read the same stream the control room does.", "followups": ["What should I fix first?", "How many deliveries are late?"]}


def h_thanks(ent: dict, q: str) -> Answer:
    return {"text": "Glad to help.", "followups": ["What should I fix first?"]}


# ---------------------------------------------------------------------------- catalogue
INTENTS: list[dict[str, Any]] = [
    {"id": "top_risk", "fn": h_top_risk, "ex": ["which delivery is most at risk", "what should I fix first", "what needs my attention", "biggest problem right now", "top priority", "kaunsi delivery sabse risky hai", "where should I look first", "worst delivery now", "anything urgent", "which delivery is going to miss its slot", "which order will break its promise", "who is about to miss the window"]},
    {"id": "trip_why", "fn": h_trip_why, "ex": ["why is DL-17 late", "explain the delay on TR-09", "what is causing this delay", "reason for the delay", "why is it behind", "DL-17 late kyun hai", "what went wrong with this delivery"]},
    {"id": "trip_eta", "fn": h_trip_eta, "ex": ["when will DL-17 arrive", "ETA for TR-09", "what time will it reach", "arrival time of the delivery", "how long until it arrives", "kab pahunchega"]},
    {"id": "recommend", "fn": h_recommend, "ex": ["what should I do about DL-17", "best option for this delivery", "how do I recover this delivery", "recommend a fix", "options to save it", "handoff or reroute", "best move to rescue TR-09", "how do I save this delivery", "what is the fix for DL-17", "how can we get it there on time"]},
    {"id": "what_if", "fn": h_what_if, "ex": ["what if we acted 3 minutes earlier", "what if we had decided sooner", "counterfactual for TR-09", "would acting earlier help", "if we had reassigned earlier"]},
    {"id": "late_count", "fn": h_late_count, "ex": ["how many deliveries are late", "on time rate", "how are we doing on promises", "how many are behind schedule", "percentage on time"]},
    {"id": "causes", "fn": h_causes, "ex": ["why are deliveries late overall", "main reasons for delays", "what is causing most delays today", "top delay causes"]},
    {"id": "hub", "fn": h_hub, "ex": ["which hub is worst", "hub performance", "on time by hub", "which depot is struggling"]},
    {"id": "vehicle_health", "fn": h_vehicle_health, "ex": ["is V-03 safe to drive", "health of EV-07", "is this van overheating", "vehicle condition of DV-15", "anything wrong with CG-13"]},
    {"id": "pull_list", "fn": h_pull_list, "ex": ["which vans should be pulled from service", "which vehicles need maintenance", "any breakdown risk", "which trucks are about to fail", "service due"]},
    {"id": "battery", "fn": h_battery, "ex": ["how much battery does EV-07 have", "which EVs arrive below reserve", "low battery vans", "who will run out of charge", "battery status"]},
    {"id": "free_evs", "fn": h_free_evs, "ex": ["which EVs are free right now", "available electric vans", "spare EV for a handoff", "idle electric vehicles"]},
    {"id": "chargers", "fn": h_chargers, "ex": ["where is the nearest charger", "are the chargers working", "charger reliability", "ghost chargers", "which charging station can I trust"]},
    {"id": "flood", "fn": h_flood, "ex": ["is there flooding right now", "any waterlogging", "flooded roads", "is it safe to drive in the rain", "paani bhar gaya kya", "hazards on my route"]},
    {"id": "weather", "fn": h_weather, "ex": ["what is the weather now", "air quality", "is it hot outside", "AQI in Mumbai", "temperature now"]},
    {"id": "bays", "fn": h_bays, "ex": ["which bay is free next", "loading bay status", "is the dock full", "yard congestion", "free slots at the hub"]},
    {"id": "safety", "fn": h_safety, "ex": ["who had the most harsh braking", "driver safety", "aggressive drivers", "safety events today", "is the risk score fair to drivers"]},
    {"id": "driver_next", "fn": h_driver_next, "ex": ["what is my next stop", "where do I go next", "my next delivery", "agla stop kaunsa hai", "how much battery do I have"]},
    {"id": "customer", "fn": h_customer, "ex": ["when will my parcel arrive", "can I change the delivery time", "reschedule my order", "where is my package"]},
    {"id": "pipeline", "fn": h_pipeline, "ex": ["is condense live", "pipeline status", "where are decisions computed", "is kafka working", "which transforms are running", "how many topics"]},
    {"id": "quality", "fn": h_quality, "ex": ["how many records were rejected", "data quality", "dead letter count", "bad data coming in", "schema drift"]},
    {"id": "tamper", "fn": h_tamper, "ex": ["is the data tamper-proof", "can I trust this data", "verify the ledger", "has anything been altered", "audit trail"]},
    {"id": "automation", "fn": h_automation, "ex": ["what did automation do", "automated decisions", "what was done without a human", "pending approvals"]},
    {"id": "risk_formula", "fn": h_risk_formula, "ex": ["how is the risk score computed", "what does R mean", "explain the risk formula", "how do you rank deliveries"]},
    {"id": "partners", "fn": h_partners, "ex": ["what did partners receive", "insurer requests", "which companies got notified", "partner ecosystem"]},
    {"id": "help", "fn": h_help, "ex": ["what can you do", "help", "how do I use you", "what can I ask"]},
    {"id": "greet", "fn": h_greet, "ex": ["hi", "hello", "hey there", "good morning", "namaste"]},
    {"id": "thanks", "fn": h_thanks, "ex": ["thanks", "thank you", "great, thanks", "shukriya"]},
]
_BY_ID = {i["id"]: i for i in INTENTS}
LABEL = {"top_risk": "Most at-risk delivery", "trip_why": "Why a delivery is late", "trip_eta": "Arrival time", "recommend": "What to do", "what_if": "What if",
         "late_count": "How many are late", "causes": "Main delay causes", "hub": "Hub performance", "vehicle_health": "Vehicle health", "pull_list": "Vans to service",
         "battery": "Battery and reserve", "free_evs": "Free EVs", "chargers": "Charger trust", "flood": "Flooding", "weather": "Weather and air", "bays": "Loading bays",
         "safety": "Driver safety", "driver_next": "Next stop", "customer": "Customer delivery", "pipeline": "Condense pipeline", "quality": "Data quality",
         "tamper": "Tamper evidence", "automation": "Automation", "risk_formula": "Risk formula", "partners": "Partners", "help": "Help", "greet": "Greeting", "thanks": "Thanks"}
EXAMPLE_Q = {i["id"]: i["ex"][0][0].upper() + i["ex"][0][1:] + "?" for i in INTENTS}


@lru_cache(maxsize=1)
def _vocab() -> set[str]:
    return {t for i in INTENTS for e in i["ex"] for t in tokens(e)} | set(SYN)


@lru_cache(maxsize=1)
def _embedded():
    """Embeddings of every example (bge-small). None when the model is not available: lexical + fuzzy still work."""
    try:
        import numpy as np
        from .rag import _embeddings
        e = _embeddings()
        if not e:
            return None
        model = e[0]
        rows = [(i["id"], ex) for i in INTENTS for ex in i["ex"]]
        vecs = np.array(list(model.embed([ex for _, ex in rows])))
        vecs = vecs / np.linalg.norm(vecs, axis=1, keepdims=True)
        return model, [r[0] for r in rows], vecs
    except Exception:
        return None


def entities(q: str) -> dict:
    from .copilot import _norm
    ent: dict[str, Any] = {}
    if m := re.search(r"\bTR-?\d+\b", q, re.I):
        ent["trip"] = _norm(m.group(0))
    if m := re.search(r"\bDL-?\d+\b", q, re.I):
        ent["delivery"] = _norm(m.group(0))
    if m := re.search(r"\b(?:EV|DV|CG|V)-?\d+\b", q, re.I):
        ent["vehicle"] = _norm(m.group(0))
    if m := re.search(r"(\d+(?:\.\d+)?)\s*(?:min|minute)", q, re.I):
        ent["minutes"] = float(m.group(1))
    return ent


def classify(q: str) -> list[tuple[str, float]]:
    vocab = _vocab()
    qt = {_fuzzy_fold(t, vocab) for t in tokens(q)}
    scores: dict[str, float] = {}
    for i in INTENTS:
        best = 0.0
        for ex in i["ex"]:
            et = set(tokens(ex))
            if not et or not qt:
                continue
            inter = len(qt & et)
            best = max(best, inter / (len(et) ** 0.5 * len(qt) ** 0.5))
        scores[i["id"]] = 0.45 * best
    emb = _embedded()
    if emb:
        import numpy as np
        model, ids, vecs = emb
        qv = np.array(list(model.query_embed([q])))[0]
        sims = vecs @ (qv / np.linalg.norm(qv))
        sem: dict[str, float] = {}
        for iid, s in zip(ids, sims):
            sem[iid] = max(sem.get(iid, -1.0), float(s))
        for k in scores:
            scores[k] += 0.55 * max(0.0, (sem.get(k, 0.0) - 0.45) / 0.45)  # bge cosine ~0.45 unrelated → ~0.9 paraphrase
    ent = entities(q)
    low = q.lower()
    if ent.get("trip") or ent.get("delivery"):
        for k in ("trip_why", "trip_eta", "recommend", "what_if"):
            scores[k] += 0.08
    if ent.get("vehicle"):
        for k in ("vehicle_health", "battery", "driver_next"):
            scores[k] += 0.06
    if "what if" in low or "had we" in low or "earlier" in low:
        scores["what_if"] += 0.25
    # cue patterns that carry intent regardless of wording
    if re.search(r"\b(how (do|can|could|should) (we|i)|any way|is there a way|what can (we|i) do|get .* (back|on time|on track)|save|rescue|recover|fix)\b", low):
        scores["recommend"] += 0.22
    if re.search(r"\b(miss|blow|break|breach|fail)\w*\b.*\b(deadline|promise|slot|window|sla)\b", low) and not (ent.get("trip") or ent.get("delivery")):
        scores["top_risk"] += 0.22
    if re.search(r"\b(when|eta|by when|what time|arriv|reach)\b", low) and not re.search(r"\b(way|how do|how can|make)\b", low):
        scores["trip_eta"] += 0.05
    return sorted(scores.items(), key=lambda kv: -kv[1])


FLOOR = 0.2


def answer(question: str, role: str = "dispatcher") -> dict[str, Any] | None:
    ranked = classify(question)
    (top, score), alts = ranked[0], ranked[1:4]
    if score < FLOOR:
        return {"answer": "I am not sure what you are asking. Did you mean one of these?", "intent": None, "confidence": round(score, 2),
                "followups": [EXAMPLE_Q[k] for k, _ in ranked[:3]], "engine": "intent-engine", "trace": []}
    ent = entities(question)
    try:
        out = _BY_ID[top]["fn"](ent, question)
    except Exception as e:  # a handler must never break the chat
        return {"answer": f"I understood this as '{LABEL[top]}' but could not read the live data ({type(e).__name__}).", "intent": top,
                "confidence": round(score, 2), "followups": [EXAMPLE_Q[k] for k, _ in alts], "engine": "intent-engine", "trace": []}
    return {"answer": out["text"], "intent": top, "intent_label": LABEL[top], "confidence": round(min(1.0, score), 2), "entities": ent,
            "followups": out.get("followups") or [EXAMPLE_Q[k] for k, _ in alts], "link": out.get("link"),
            "engine": "intent-engine" + (" + semantic" if _embedded() else " (lexical)"), "trace": [{"tool": f"intent:{top}", "input": ent}]}
