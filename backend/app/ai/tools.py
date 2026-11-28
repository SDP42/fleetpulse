"""Tools the FleetPulse copilot can call. Each returns a JSON string so both Claude and the offline
planner consume the same evidence. All tools are read-only except none — the copilot never acts."""
from __future__ import annotations

import json
import re
import sqlite3

from fleetpulse_processor.reference import VEHICLES

from ..config import settings
from ..db import SessionLocal
from ..features import counterfactual, evidence, geo, partners
from ..routers.api import fleet as fleet_snapshot
from ..simulator import sim
from . import anomaly, rag

SCHEMA = """SQLite tables (read-only):
event_log(id, run_id, event_id, topic, event_type, entity_id, vehicle_id, trip_id, trace_id, event_time TEXT ISO-UTC, payload JSON)
  topics: raw.vehicle.v1, raw.ops.v1, raw.infra.v1 (inputs), state.v1, alerts.v1, rejected.v1 (Condense outputs)
  input payloads live at json_extract(payload,'$.payload.<field>'), e.g. '$.payload.speed_kph', '$.payload.soc_pct'
projection(run_id, kind='trip', entity_id=trip_id, version, as_of, payload JSON)  -- latest trip state; json_extract(payload,'$.risk.R'), '$.lateness_min', '$.vehicle_id'
alert(run_id, alert_id, trip_id, status, severity, score, opened_at, updated_at, payload JSON)
action(run_id, request_id, trip_id, action_type, candidate_id, status, actor_alias, created_at)"""

_FORBIDDEN = re.compile(r"\b(insert|update|delete|drop|alter|create|attach|pragma|replace|vacuum)\b", re.I)


def _j(x) -> str:
    return json.dumps(x, default=str)[:12000]


def run_sql(query: str) -> str:
    q = query.strip().rstrip(";")
    if ";" in q or not re.match(r"^(select|with)\b", q, re.I) or _FORBIDDEN.search(q):
        return _j({"error": "Only a single read-only SELECT/WITH statement is allowed."})
    if not re.search(r"\blimit\s+\d+", q, re.I):
        q += " LIMIT 50"
    path = settings.database_url.removeprefix("sqlite:///")
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=3)
    try:
        cur = con.execute(q)
        cols = [d[0] for d in cur.description]
        rows = [dict(zip(cols, r)) for r in cur.fetchmany(50)]
        return _j({"columns": cols, "rows": rows, "row_count": len(rows), "current_run_id": sim.run_id})
    except sqlite3.Error as e:
        return _j({"error": str(e)})
    finally:
        con.close()


def fleet_overview() -> str:
    with SessionLocal() as db:
        snap = fleet_snapshot("current", db)
    trips = [{k: t[k] for k in ("trip_id", "delivery_id", "vehicle_id", "eta", "deadline", "lateness_min", "slack_min",
                                "arrival_soc_pct", "reason_codes")} | {"R": t["risk"]["R"], "band": t["risk"]["band"]}
             for t in snap["trips"]]
    return _j({"run_id": snap["run_id"], "clock_ist": snap["sim"]["clock_ist"], "trips": trips,
               "open_cases": [{k: c.get(k) for k in ("alert_id", "trip_id", "severity", "score")} for c in snap["open_cases"]]})


def trip_details(trip_id: str) -> str:
    with SessionLocal() as db:
        from ..models import Projection
        from sqlalchemy import select
        row = db.scalar(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip",
                                                 Projection.entity_id == trip_id.upper()))
    if not row:
        return _j({"error": f"no trip {trip_id} in run {sim.run_id}"})
    p = dict(row.payload)
    p["candidates"] = [{k: c[k] for k in ("candidate_id", "label", "eta", "lateness_min", "feasible", "rejected_reasons")}
                       | ({"rank": c["rank"]} if "rank" in c else {}) for c in p.get("candidates", [])]
    p.pop("parent_event_ids", None)
    return _j(p)


def search_playbook(query: str) -> str:
    return _j(rag.search(query, k=3))


def what_if(trip_id: str, decision_minute: float = 5.0) -> str:
    r = counterfactual.compare(trip_id.upper(), sim.seed, round(decision_minute * 60 / 10) * 10)
    for o in [r["baseline"], *r["options"]]:
        o.pop("risk_trace", None)
    return _j(r)


def evidence_pack(trip_id: str) -> str:
    with SessionLocal() as db:
        try:
            p = evidence.build_pack(db, sim.run_id, trip_id.upper())
        except LookupError as e:
            return _j({"error": str(e)})
    for ln in p["delay_attribution"]:
        ln["evidence"] = [e["event_id"] for e in ln["evidence"]]
    return _j(p)


def vehicle_health(vehicle_id: str) -> str:
    vid = vehicle_id.upper()
    ref = VEHICLES.get(vid)
    if not ref:
        return _j({"error": "unknown vehicle"})
    st = sim.processor.vehicles.get(vid, {})
    reading = {**(st.get("health") or {}), **(st.get("ev") or {}), **({"speed_kph": (st.get("gps") or {}).get("speed_kph")})}
    with SessionLocal() as db:
        warranty = partners.warranty(db, sim.run_id, vid)
    h, crit, reasons = sim.processor._health(vid, sim.clock)
    return _j({"vehicle_id": vid, "type": ref["type"], "rule_health_H": h, "critical": crit, "rule_reasons": reasons,
               "ml": anomaly.score(ref["profile"], reading), "warranty_preassessment": warranty["verdict"],
               "fault_codes": warranty.get("fault_codes")})


def public_chargers(vehicle_id: str) -> str:
    gps = (sim.processor.vehicles.get(vehicle_id.upper()) or {}).get("gps")
    if not gps:
        return _j({"error": "no position yet"})
    return _j(geo.nearest_chargers(gps["lat"], gps["lon"], 5))


REGISTRY = {"public_chargers": public_chargers, "run_sql": run_sql, "fleet_overview": fleet_overview, "trip_details": trip_details,
            "search_playbook": search_playbook, "what_if": what_if, "evidence_pack": evidence_pack,
            "vehicle_health": vehicle_health}
