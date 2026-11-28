"""Fleet insights for drivers, financiers and planners.

* Driver fair-score — harsh events discounted by the context the stream already knows (congestion,
  rain, other vehicles braking at the same place), so drivers are not blamed for the city.
* Battery lease-risk certificate — usage-based battery risk grade for lessors / financiers.
* Festival-surge digital twin — Monte-Carlo of the fleet at higher demand to size vans, bays and chargers.
All inputs are synthetic; outputs support human review, not discipline or credit decisions.
"""
from __future__ import annotations

from datetime import datetime
from functools import lru_cache
from typing import Any

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from fleetpulse_processor.reference import VEHICLES

from ..models import EventLog

EVENT_WEIGHT = {"harsh_brake": 1.0, "harsh_accel": 0.8, "overspeed": 1.2}


def _t(iso: str) -> datetime:
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def _raw(db: Session, run_id: str) -> list[EventLog]:
    return list(db.scalars(select(EventLog).where(EventLog.run_id == run_id, EventLog.topic.like("raw.%"))
                           .order_by(EventLog.event_time)))


def _latest_before(rows: list[EventLog], et: str, when: datetime, pred=lambda p: True) -> dict | None:
    best = None
    for r in rows:
        if r.event_type == et and _t(r.event_time) <= when and pred(r.payload["payload"]):
            best = r.payload["payload"]
    return best


# ------------------------------------------------------------------ driver fair-score
def driver_fair_score(db: Session, run_id: str, vehicle_id: str) -> dict[str, Any]:
    rows = _raw(db, run_id)
    events = [r for r in rows if r.event_type == "driving.event" and r.vehicle_id == vehicle_id]
    if not events:
        return {"vehicle_id": vehicle_id, "events": 0, "raw_score": 100, "fair_score": 100,
                "note": "No harsh events in this run."}
    details, raw_pen, fair_pen = [], 0.0, 0.0
    for r in events:
        p, when = r.payload["payload"], _t(r.event_time)
        road = _latest_before(rows, "road.status", when, lambda x: x.get("segment_id") == p.get("segment_id"))
        rain = _latest_before(rows, "weather.rain", when)
        congestion = max(0.0, 1 - road["mean_speed_kph"] / road["baseline_speed_kph"]) if road else 0.0
        wet = min(1.0, (rain or {}).get("rain_mm_h", 0) / 40)
        others = {x.vehicle_id for x in rows if x.event_type == "driving.event" and x.vehicle_id != vehicle_id
                  and abs((_t(x.event_time) - when).total_seconds()) < 120
                  and x.payload["payload"].get("segment_id") == p.get("segment_id")}
        cluster = min(1.0, len(others) / 2)
        ctx = min(0.8, 0.5 * congestion + 0.3 * wet + 0.2 * cluster)
        pen = EVENT_WEIGHT.get(p["kind"], 1.0) * p["severity"] * 10
        raw_pen += pen
        fair_pen += pen * (1 - ctx)
        why = [f"segment at {100 * (1 - congestion):.0f}% of baseline speed" if congestion > 0.2 else None,
               f"rain {rain['rain_mm_h']:.0f} mm/h" if rain and rain.get("rain_mm_h", 0) >= 10 else None,
               f"{len(others)} other vehicles braked here" if others else None]
        details.append({"event_id": r.event_id, "time": r.event_time, "kind": p["kind"], "severity": p["severity"],
                        "segment_id": p.get("segment_id"), "context_discount": round(ctx, 2),
                        "context": [w for w in why if w] or ["no mitigating context"]})
    raw, fair = max(0, round(100 - raw_pen)), max(0, round(100 - fair_pen))
    coaching = ("Most harsh braking happened in heavy congestion — coach on following distance in stop-go traffic, "
                "not on aggressive driving." if fair - raw >= 8 else
                "Events persist without mitigating context — schedule a review conversation.")
    return {"vehicle_id": vehicle_id, "events": len(events), "raw_score": raw, "fair_score": fair,
            "context_credit": fair - raw, "details": details, "coaching_note": coaching,
            "use": "Supports a coaching conversation; not evidence of misconduct and not for insurance pricing without consent."}


# ------------------------------------------------------------------ battery lease risk
def battery_certificate(db: Session, run_id: str, vehicle_id: str) -> dict[str, Any]:
    ref = VEHICLES.get(vehicle_id)
    if not ref or ref["type"] != "ev":
        raise LookupError("battery certificate applies to EVs only")
    evs = [r.payload["payload"] for r in _raw(db, run_id) if r.event_type == "vehicle.ev" and r.vehicle_id == vehicle_id]
    if not evs:
        raise LookupError("no EV telemetry yet")
    soc = [e["soc_pct"] for e in evs]
    temps = [e["battery_temp_c"] for e in evs if e.get("battery_temp_c") is not None]
    soh = evs[-1].get("soh_pct")
    deep = sum(1 for s in soc if s < 15)
    hot = sum(1 for t in temps if t >= 45)
    penalties = {"state_of_health": max(0.0, (100 - (soh or 90)) * 1.5), "deep_discharge_samples": deep * 4.0,
                 "high_temperature_samples": hot * 3.0, "low_soc_operation": 6.0 if min(soc) < 25 else 0.0}
    score = max(0.0, 100 - sum(penalties.values()))
    grade = "A" if score >= 90 else "B" if score >= 80 else "C" if score >= 65 else "D" if score >= 50 else "E"
    import hashlib
    import json
    cert = {"certificate": "battery.usage_risk", "vehicle_id": vehicle_id, "pack_kwh": ref["usable_kwh"],
            "samples": len(evs), "soh_pct": soh, "soh_source": evs[-1].get("soh_source", "unknown"),
            "min_soc_pct": min(soc), "max_temp_c": max(temps) if temps else None,
            "penalties": {k: round(v, 1) for k, v in penalties.items()}, "usage_score": round(score, 1), "grade": grade,
            "residual_value_signal": {"A": "on plan", "B": "on plan", "C": "watch", "D": "re-price", "E": "inspect"}[grade],
            "for": "Lessor / financier / insurer (shared with fleet consent)",
            "disclaimer": "Usage-based indicator from synthetic telemetry; SoH is a labelled synthetic input, not a lab measurement."}
    cert["integrity"] = {"sha256": hashlib.sha256(json.dumps(cert, sort_keys=True, default=str).encode()).hexdigest()}
    return cert


# ------------------------------------------------------------------ festival surge digital twin
@lru_cache(maxsize=32)
def surge_twin(demand_multiplier: float = 1.5, vans: int = 5, bays: int = 2, chargers: int = 4,
               runs: int = 400, seed: int = 11) -> dict[str, Any]:
    """Monte-Carlo of a 4-hour delivery wave. Returns on-time share and bottlenecks, plus a sizing sweep."""
    def simulate(m: float, n_vans: int, n_bays: int, n_chg: int, rng: np.random.Generator) -> dict:
        base_per_hour = 9.0
        n = rng.poisson(base_per_hour * m * 4)
        arrivals = np.sort(rng.uniform(0, 240, n))
        van_free = np.zeros(n_vans)
        bay_free = np.zeros(n_bays)
        chg_free = np.zeros(n_chg)
        energy = np.full(n_vans, 0.7)  # fraction of pack
        late, bay_waits, chg_waits = 0, [], []
        for a in arrivals:
            v = int(np.argmin(van_free))
            start = max(a, van_free[v])
            travel = rng.lognormal(np.log(24), 0.35) * (1.0 + 0.25 * (m - 1))  # festival traffic
            if energy[v] < 0.18:
                c = int(np.argmin(chg_free))
                cw = max(0.0, chg_free[c] - start)
                chg_waits.append(cw)
                chg_free[c] = start + cw + 25
                start += cw + 25
                energy[v] = 0.8
            arrive = start + travel
            b = int(np.argmin(bay_free))
            bw = max(0.0, bay_free[b] - arrive)
            bay_waits.append(bw)
            service = rng.uniform(5, 10)
            bay_free[b] = arrive + bw + service
            done = arrive + bw + service
            van_free[v] = done + travel * 0.6  # return leg
            energy[v] -= travel * 1.6 * 0.35 / 50
            if done - a > 60:  # 60-minute promise
                late += 1
        return {"orders": n, "on_time": 1 - late / max(1, n), "p90_bay_wait": float(np.percentile(bay_waits, 90)) if bay_waits else 0.0,
                "charge_queue_p90": float(np.percentile(chg_waits, 90)) if chg_waits else 0.0}

    rng = np.random.default_rng(seed)
    res = [simulate(demand_multiplier, vans, bays, chargers, rng) for _ in range(runs)]
    on_time = np.array([r["on_time"] for r in res])
    sweep = []
    for v in range(vans, vans + 6):
        r2 = [simulate(demand_multiplier, v, bays, chargers, np.random.default_rng(seed + v)) for _ in range(120)]
        sweep.append({"vans": v, "on_time_mean": round(float(np.mean([x["on_time"] for x in r2])), 3)})
    need = next((s["vans"] for s in sweep if s["on_time_mean"] >= 0.95), None)
    bottleneck = "bays" if np.mean([r["p90_bay_wait"] for r in res]) > 10 else "vans"
    return {"demand_multiplier": demand_multiplier, "vans": vans, "bays": bays, "chargers": chargers, "runs": runs,
            "orders_mean": round(float(np.mean([r["orders"] for r in res])), 1),
            "on_time_mean": round(float(on_time.mean()), 3), "on_time_p10": round(float(np.percentile(on_time, 10)), 3),
            "p90_bay_wait_min": round(float(np.mean([r["p90_bay_wait"] for r in res])), 1),
            "p90_charge_queue_min": round(float(np.mean([r["charge_queue_p90"] for r in res])), 1),
            "primary_bottleneck": bottleneck, "van_sweep": sweep, "vans_for_95pct_on_time": need,
            "assumptions": "Poisson orders (9/h × multiplier), lognormal 24-min legs slowed 25% per +1.0 demand, "
                           "5–10 min service, 60-min promise, 25-min top-up below 18% charge. Synthetic planning model."}
