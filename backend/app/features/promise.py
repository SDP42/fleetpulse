"""Promise engine — quote a delivery window the fleet can actually keep, before accepting an order.

Today promises are fixed marketing slots, and the dispatcher discovers the problem later. Here, for a new
order at a drop point, each eligible vehicle is costed from its live position: real road time (OSRM,
fallback estimate) × current congestion, bay wait, service time and handoff, after health and energy
checks. The window width comes from the held-out ML error (docs/ml/metrics.json), so it is honest about
uncertainty. Returns the best vehicle, the window, and why others were rejected.
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Any

from fleetpulse_processor.reference import RESERVE_PCT, VEHICLES
from fleetpulse_processor.risk import arrival_soc

from ..integrations.realworld import route
from ..ml.models import METRICS
from ..simulator import sim

IST = timezone(timedelta(hours=5, minutes=30))


def _mae() -> float:
    try:
        return float(json.loads(METRICS.read_text())["eta_mae_min"]["ml_corrected"])
    except (OSError, KeyError, ValueError):
        return 5.0


def quote(lat: float, lon: float, service_min: float = 6.0, zone_wait_min: float = 0.0) -> dict[str, Any]:
    p = sim.processor
    busy = {t["vehicle_id"] for t in p.trips.values() if t["status"] != "completed"}
    congestion = max([1.0] + [r["baseline_speed_kph"] / max(3.0, r["mean_speed_kph"]) for r in p.roads.values()])
    mult = 1 + 0.25 * (congestion - 1)  # share of route on the worst segment, as in the engine
    half_width = round(1.28 * _mae(), 1)  # ≈80 % band assuming roughly normal errors around the MAE scale
    now = sim.clock
    options = []
    for vid, ref in VEHICLES.items():
        st = p.vehicles.get(vid, {})
        gps = st.get("gps") or {"lat": ref["home"][0], "lon": ref["home"][1]}
        reasons = []
        h, crit, hr = p._health(vid, now)
        if h >= 0.5 or crit:
            reasons.append(f"health review ({', '.join(hr)})")
        rt = route((gps["lat"], gps["lon"]), (lat, lon))
        busy_penalty = 25.0 if vid in busy else 0.0
        if ref["type"] == "ev":
            ev = st.get("ev")
            if not ev:
                reasons.append("no fresh energy data")
            else:
                soc = arrival_soc(ev["usable_kwh"], ev["soc_pct"], rt["distance_km"], ev["kwh_per_km"])
                if soc < RESERVE_PCT:
                    reasons.append(f"arrives at {soc:.1f}% < {RESERVE_PCT:.0f}% reserve")
        minutes = busy_penalty + rt["free_flow_min"] * mult + zone_wait_min + service_min
        eta = now + timedelta(minutes=minutes)
        options.append({"vehicle_id": vid, "feasible": not reasons, "rejected_because": reasons,
                        "road_km": rt["distance_km"], "route_source": rt["source"], "busy": vid in busy,
                        "eta": eta.isoformat(), "minutes": round(minutes, 1)})
    ok = sorted([o for o in options if o["feasible"]], key=lambda o: o["minutes"])
    best = ok[0] if ok else None
    window = None
    if best:
        e = datetime.fromisoformat(best["eta"])
        window = {"from": (e - timedelta(minutes=half_width / 2)).astimezone(IST).strftime("%H:%M"),
                  "to": (e + timedelta(minutes=half_width)).astimezone(IST).strftime("%H:%M"),
                  "promise_by": (e + timedelta(minutes=half_width)).astimezone(IST).strftime("%H:%M")}
    return {"drop": {"lat": lat, "lon": lon}, "quoted_at_ist": now.astimezone(IST).strftime("%H:%M"),
            "best_vehicle": best and best["vehicle_id"], "window_ist": window,
            "uncertainty_note": f"Window width from held-out ETA error (MAE {_mae()} min, ≈80 % band); "
                                f"congestion multiplier {mult:.2f} from live road probes.",
            "options": sorted(options, key=lambda o: (not o["feasible"], o["minutes"]))}
