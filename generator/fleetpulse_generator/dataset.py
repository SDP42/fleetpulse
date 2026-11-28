"""Labeled synthetic scenario generator for model training and evaluation.

Each scenario draws a hidden *ground truth* (true congestion, true bay wait, rain slowdown, noise) and
then emits only what sensors would see: noisy road probes, sometimes too few vehicles, sometimes a
stale or missing bay feed, rain-gauge readings the rule engine does not use for ETA. The label is the
true completion time, so models can be scored on held-out seeds against the rule-based estimate.

Deterministic per seed; no real people, vehicles or places.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from .scenario import IST

PLAN_SPEED = 43.2


@dataclass
class Truth:
    seed: int
    deadline_min: float
    completion_min: float
    late_min: float
    late: bool
    disrupted: bool
    causes: list[str]
    params: dict


def _iso(t: datetime) -> str:
    return t.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def scenario(seed: int, decision_s: int = 150) -> tuple[list[tuple[float, dict]], Truth]:
    rnd = random.Random(seed)
    start = datetime(2026, 7, 14, 10, 0, tzinfo=IST)  # a monsoon weekday
    km = rnd.uniform(8, 28)
    service = rnd.uniform(3, 8)
    free_travel = km / PLAN_SPEED * 60
    slack0 = rnd.uniform(-2, 22)
    deadline = free_travel + service + slack0
    congested = rnd.random() < 0.5
    ratio = rnd.uniform(0.22, 0.75) if congested else rnd.uniform(0.85, 1.0)
    probes = rnd.randint(3, 7) if congested and rnd.random() < 0.75 else rnd.randint(1, 2) if congested else rnd.randint(3, 6)
    bay_busy = rnd.random() < 0.4
    bay_wait_true = rnd.uniform(5, 22) if bay_busy else 0.0
    bay_feed = "fresh" if rnd.random() < 0.8 else "missing"
    rain = rnd.choice([0, 0, 0, rnd.uniform(5, 25), rnd.uniform(25, 70)])
    soc = rnd.uniform(14, 85)
    hot = rnd.random() < 0.12
    harsh = rnd.choice([0, 0, 0, 1, 2, 3])

    # hidden truth: rain slows everything (rules ignore it), congestion bites a share of the route
    share = 0.25
    travel_true = free_travel * (1 + share * (1 / ratio - 1)) * (1 + 0.006 * rain) * math.exp(rnd.gauss(0, 0.07))
    completion = travel_true + bay_wait_true * rnd.uniform(0.75, 1.25) + service + rnd.gauss(0, 1.2)
    late_min = completion - deadline
    causes = [c for c, on in (("congestion", congested), ("bay", bay_busy), ("rain", rain >= 25), ("battery_temp", hot)) if on]

    ev: list[tuple[float, dict]] = []
    n = 0

    def add(t: float, et: str, entity: str, payload: dict, **ids):
        nonlocal n
        n += 1
        ev.append((t, {"schema_version": "1.0", "event_id": f"D{seed}-{n}", "event_type": et,
                       "event_time": _iso(start + timedelta(seconds=t)), "source": "dataset-generator",
                       "run_id": f"DS-{seed}", "entity_id": entity, "trace_id": f"D{seed}-{n}", "payload": payload, **ids}))

    ids = {"vehicle_id": "EV-07", "trip_id": "TR-09", "delivery_id": "DL-17"}
    add(0, "delivery.plan", "DL-17", {"delivery_id": "DL-17", "trip_id": "TR-09", "vehicle_id": "EV-07",
                                     "deadline": _iso(start + timedelta(minutes=deadline)), "remaining_km": round(km, 2),
                                     "service_min": round(service, 1), "status": "en_route"}, **ids)
    add(0, "vehicle.ev", "EV-07", {"soc_pct": round(soc, 1), "usable_kwh": 50, "battery_temp_c": 52 if hot else 31,
                                   "kwh_per_km": 0.35, "soh_pct": 95, "soh_source": "synthetic"}, vehicle_id="EV-07")
    add(1, "vehicle.ev", "EV-02", {"soc_pct": 70, "usable_kwh": 50, "battery_temp_c": 30, "kwh_per_km": 0.35,
                                   "soh_pct": 97, "soh_source": "synthetic"}, vehicle_id="EV-02")
    for t in range(30, decision_s + 1, 30):
        observed = 38 * ratio * rnd.uniform(0.85, 1.15)  # noisy probe mean
        add(t, "road.status", "SEG-12", {"segment_id": "SEG-12", "mean_speed_kph": round(observed, 1),
                                         "baseline_speed_kph": 38, "distinct_vehicles": probes})
        if bay_feed == "fresh":
            add(t, "zone.status", "Z-1", {"zone_id": "Z-1", "capacity": 1, "occupied": 1 if bay_busy else 0, "held": 0,
                                          "expected_wait_min": round(bay_wait_true * rnd.uniform(0.8, 1.2), 1) if bay_busy else 0,
                                          "max_vehicle_length_m": 6.0, "state_version": t})
        if rain:
            add(t, "weather.rain", "WARD-L", {"ward": "L", "rain_mm_h": round(rain * rnd.uniform(0.8, 1.2), 1)})
        add(t, "vehicle.gps", "EV-07", {"lat": 19.07, "lon": 72.88, "speed_kph": round(36 * ratio + rnd.uniform(-3, 3), 1),
                                        "segment_id": "SEG-12"}, **ids)
    for i in range(harsh):
        add(40 + 25 * i, "driving.event", "EV-07", {"kind": "harsh_brake", "severity": round(rnd.uniform(0.4, 0.8), 2),
                                                    "segment_id": "SEG-12"}, **ids)
    ev.sort(key=lambda x: x[0])
    truth = Truth(seed, deadline, completion, late_min, late_min > 0, bool(causes), causes,
                  {"km": km, "ratio": ratio, "probes": probes, "bay_busy": bay_busy, "bay_feed": bay_feed, "rain": rain,
                   "soc": soc, "hot": hot, "harsh": harsh})
    return ev, truth
