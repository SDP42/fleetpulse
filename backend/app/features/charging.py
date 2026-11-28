"""Smart charging planner — when to charge each EV so it is ready for its next shift at the lowest cost and carbon.

Inputs: current SoC, pack size, energy needed for the next shift (+ reserve), shift start, depot charger power,
a time-of-day (ToD) tariff and an hourly grid-carbon profile. Greedy over hourly slots ranked by a blended
cost (₹ + carbon price), respecting charger count. Compares with "plug in on arrival" (what fleets do today).

Tariff and carbon numbers are illustrative assumptions modelled on Indian commercial ToD structures (peak
evening surcharge, solar-hour discount) — not any utility's actual schedule.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fleetpulse_processor.reference import VEHICLES

IST = timezone(timedelta(hours=5, minutes=30))
BASE_RS_PER_KWH = 8.0
# hour → multiplier (solar-hour discount 10:00–16:00, evening peak 18:00–22:00)
TOD = {h: (0.8 if 10 <= h < 16 else 1.2 if 18 <= h < 22 else 1.0) for h in range(24)}
# hour → grid kgCO2e/kWh (lower around solar noon, higher at night coal-heavy evening)
CARBON = {h: round(0.82 - 0.18 * max(0.0, 1 - abs(h - 13) / 4), 3) for h in range(24)}
CARBON_PRICE_RS_PER_KG = 2.0  # internal shadow price to trade money against emissions


def plan(vehicle_socs: dict[str, float], now: datetime | None = None, arrive_hour: int = 18, next_shift_hour: int = 8,
         shift_km: float = 90, chargers: int = 2, charger_kw: float = 30.0, reserve_pct: float = 15.0) -> dict[str, Any]:
    today = (now or datetime.now(IST)).astimezone(IST).replace(minute=0, second=0, microsecond=0)
    start = today.replace(hour=arrive_hour)  # vans return to the depot at end of shift
    shift = (start + timedelta(days=1)).replace(hour=next_shift_hour) if next_shift_hour <= arrive_hour \
        else start.replace(hour=next_shift_hour)
    hours = []
    t = start
    while t < shift:
        hours.append(t)
        t += timedelta(hours=1)
    load = {h: 0 for h in hours}
    plans, smart_cost, naive_cost, smart_co2, naive_co2 = [], 0.0, 0.0, 0.0, 0.0
    order = sorted(vehicle_socs, key=lambda v: vehicle_socs[v])  # neediest first
    for vid in order:
        ref = VEHICLES[vid]
        cap = ref["usable_kwh"]
        need_pct = min(100.0, shift_km * ref["kwh_per_km"] / cap * 100 + reserve_pct)
        need_kwh = max(0.0, (need_pct - vehicle_socs[vid]) / 100 * cap)
        remaining, slots = need_kwh, []
        ranked = sorted(hours, key=lambda h: BASE_RS_PER_KWH * TOD[h.hour] + CARBON_PRICE_RS_PER_KG * CARBON[h.hour])
        for h in ranked:
            if remaining <= 0:
                break
            if load[h] >= chargers:
                continue
            e = min(charger_kw, remaining)
            load[h] += 1
            remaining -= e
            rs, co2 = e * BASE_RS_PER_KWH * TOD[h.hour], e * CARBON[h.hour]
            smart_cost += rs
            smart_co2 += co2
            slots.append({"hour": h.strftime("%H:00"), "kwh": round(e, 1), "rs": round(rs, 1), "kgco2e": round(co2, 2)})
        # naive: plug in immediately on arrival, continuous charging
        n_rem, h = need_kwh, start
        while n_rem > 0 and h < shift:
            e = min(charger_kw, n_rem)
            naive_cost += e * BASE_RS_PER_KWH * TOD[h.hour]
            naive_co2 += e * CARBON[h.hour]
            n_rem -= e
            h += timedelta(hours=1)
        plans.append({"vehicle_id": vid, "soc_now": vehicle_socs[vid], "target_soc": round(need_pct, 1),
                      "energy_kwh": round(need_kwh, 1), "ready_for_shift": remaining <= 0.01,
                      "slots": sorted(slots, key=lambda s: s["hour"])})
    return {"window": f"{start:%d %b %H:00} → {shift:%d %b %H:00} IST", "chargers": chargers, "charger_kw": charger_kw,
            "plans": plans,
            "smart": {"cost_rs": round(smart_cost, 0), "kgco2e": round(smart_co2, 1)},
            "plug_in_on_arrival": {"cost_rs": round(naive_cost, 0), "kgco2e": round(naive_co2, 1)},
            "savings": {"rs": round(naive_cost - smart_cost, 0), "kgco2e": round(naive_co2 - smart_co2, 1),
                        "pct_cost": round(100 * (naive_cost - smart_cost) / naive_cost, 1) if naive_cost else 0.0},
            "assumptions": "Illustrative ToD (−20 % 10–16 h, +20 % 18–22 h on ₹8/kWh), illustrative hourly grid carbon, "
                           "₹2/kg shadow carbon price, depot chargers 30 kW. Not a utility tariff."}
