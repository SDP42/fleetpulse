"""Predictive maintenance — time until a vehicle reaches its warning / critical thresholds.

Fits a least-squares trend to recent temperature (engine or battery) and vibration samples on the scenario
clock and projects when each crosses the profile threshold. Confidence comes from the fit (R²) and sample
count. Turns "V-03 is hot" into "V-03 reaches critical in ~6 min at the current trend — pull it before the
next dispatch". Demo thresholds from versioned profiles; not a certified prognostic.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from fleetpulse_processor.reference import PROFILES, VEHICLES

from ..models import EventLog


def _t(iso: str) -> datetime:
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def _trend(ts: list[float], ys: list[float], warn: float | None, crit: float | None) -> dict[str, Any]:
    if len(ys) < 4 or np.ptp(ts) == 0:
        return {"status": "insufficient data", "samples": len(ys)}
    x = np.array(ts) - ts[-1]  # minutes relative to latest sample
    y = np.array(ys)
    slope, icpt = np.polyfit(x, y, 1)
    pred = slope * x + icpt
    ss_res, ss_tot = float(((y - pred) ** 2).sum()), float(((y - y.mean()) ** 2).sum()) or 1e-9
    r2 = max(0.0, 1 - ss_res / ss_tot)
    now_v = float(icpt)

    def eta(th):
        if th is None:
            return None
        if now_v >= th:
            return 0.0
        return round((th - now_v) / slope, 1) if slope > 1e-6 else None

    conf = "high" if r2 > 0.8 and len(ys) >= 8 else "medium" if r2 > 0.5 else "low"
    return {"current": round(now_v, 2), "slope_per_min": round(float(slope), 4), "r2": round(r2, 2), "samples": len(ys),
            "minutes_to_warning": eta(warn), "minutes_to_critical": eta(crit), "confidence": conf}


def prognosis(db: Session, run_id: str) -> list[dict[str, Any]]:
    rows = list(db.scalars(select(EventLog).where(EventLog.run_id == run_id,
                                                  EventLog.event_type.in_(("vehicle.health", "vehicle.ev")))
                           .order_by(EventLog.event_time)))
    out = []
    for vid, ref in VEHICLES.items():
        prof = PROFILES[ref["profile"]]
        mine = [r for r in rows if r.vehicle_id == vid]
        if not mine:
            continue
        t0 = _t(mine[0].event_time)
        key = "engine_temp_c" if ref["type"] == "diesel" else "battery_temp_c"
        temps = [((_t(r.event_time) - t0).total_seconds() / 60, r.payload["payload"].get(key)) for r in mine]
        temps = [(t, v) for t, v in temps if v is not None][-20:]
        vib = [((_t(r.event_time) - t0).total_seconds() / 60, r.payload["payload"].get("vibration_rms_g")) for r in mine]
        vib = [(t, v) for t, v in vib if v is not None][-20:]
        warn = prof.get("engine_temp_warn_c") or prof.get("battery_temp_warn_c")
        crit = prof.get("engine_temp_crit_c") or prof.get("battery_temp_crit_c")
        tt = _trend([a for a, _ in temps], [b for _, b in temps], warn, crit)
        vv = _trend([a for a, _ in vib], [b for _, b in vib], prof.get("vibration_warn_g"), None) if vib else None
        crit_in, warn_in = tt.get("minutes_to_critical"), tt.get("minutes_to_warning")
        action = ("pull from service now" if crit_in is not None and crit_in <= 5 else
                  f"inspect before next dispatch (critical in ~{crit_in:.0f} min)" if crit_in is not None and crit_in < 30 else
                  "plan inspection at end of shift" if warn_in is not None and warn_in < 30 else
                  "monitor" if warn_in is not None else "no adverse trend")
        out.append({"vehicle_id": vid, "type": ref["type"], "temperature": {"signal": key, "warn": warn, "crit": crit, **tt},
                    "vibration": vv, "recommended_action": action})
    return sorted(out, key=lambda r: (r["temperature"].get("minutes_to_critical") is None,
                                      r["temperature"].get("minutes_to_critical") or 1e9))
