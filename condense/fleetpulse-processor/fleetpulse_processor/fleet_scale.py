"""Scaled synthetic city fleet around the canonical S1 story.

Deterministic (seeded) so every run, the processor and the generator agree. Coordinates are public locality
centroids in Mumbai / MMR used as context only; customers, plates and vehicles are synthetic.
"""
from __future__ import annotations

import math
import random

# Micro-hubs (dark stores / cross-docks) with two loading bays each.
HUBS: dict[str, dict] = {
    "H-AND": {"name": "Andheri MIDC hub", "lat": 19.1197, "lon": 72.8656},
    "H-LPL": {"name": "Lower Parel hub", "lat": 18.9950, "lon": 72.8300},
    "H-THN": {"name": "Thane Wagle hub", "lat": 19.1972, "lon": 72.9561},
    "H-TRB": {"name": "Turbhe hub (Navi Mumbai)", "lat": 19.0745, "lon": 73.0166},
    "H-BOR": {"name": "Borivali hub", "lat": 19.2307, "lon": 72.8567},
    "H-CHB": {"name": "Chembur hub", "lat": 19.0522, "lon": 72.9005},
    "H-MLD": {"name": "Malad hub", "lat": 19.1874, "lon": 72.8484},
    "H-BKC": {"name": "BKC cross-dock", "lat": 19.0660, "lon": 72.8680},
}

# Drop localities (name, lat, lon) — public centroids.
DROPS = [
    ("Colaba", 18.9067, 72.8147), ("Churchgate", 18.9322, 72.8264), ("Worli", 19.0176, 72.8170), ("Dadar West", 19.0213, 72.8424),
    ("Mahim", 19.0390, 72.8400), ("Bandra West", 19.0596, 72.8295), ("Khar", 19.0728, 72.8360), ("Santacruz East", 19.0800, 72.8540),
    ("Vile Parle", 19.0990, 72.8440), ("Juhu", 19.1075, 72.8263), ("Jogeshwari", 19.1365, 72.8490), ("Goregaon East", 19.1663, 72.8526),
    ("Kandivali", 19.2048, 72.8526), ("Dahisar", 19.2502, 72.8592), ("Mulund", 19.1726, 72.9565), ("Bhandup", 19.1430, 72.9380),
    ("Vikhroli", 19.1110, 72.9270), ("Ghatkopar East", 19.0790, 72.9080), ("Kurla West", 19.0726, 72.8826), ("Sion", 19.0420, 72.8640),
    ("Wadala", 19.0176, 72.8562), ("Byculla", 18.9790, 72.8330), ("Nerul", 19.0330, 73.0297), ("Belapur", 19.0235, 73.0389),
    ("Kharghar", 19.0473, 73.0699), ("Airoli", 19.1590, 72.9986), ("Ghodbunder Rd", 19.2600, 72.9700), ("Powai Hiranandani", 19.1186, 72.9100),
]

CUSTOMERS = ["pharmacy", "grocer", "electronics store", "clinic", "bakery", "hardware store", "apparel outlet", "cafe",
             "stationery shop", "diagnostics lab", "pet store", "salon supplies"]
LOADS = ["4 totes", "6 totes", "9 crates", "12 parcels", "18 crates", "22 parcels", "3 cold boxes", "8 sacks", "15 cartons"]

CLASSES = [  # (prefix, type, model, usable_kwh, kwh_per_km, length_m, profile, share)
    ("EV", "ev", "e-LCV 1t (synthetic)", 50, 0.34, 4.1, "ev-van-v1", 0.45),
    ("EV", "ev", "e-van 600 kg (synthetic)", 30, 0.22, 3.8, "ev-van-v1", 0.2),
    ("CG", "cng", "CNG mini-truck (synthetic)", None, None, 4.6, "diesel-van-v1", 0.15),
    ("DV", "diesel", "Diesel LCV 2t (synthetic)", None, None, 5.3, "diesel-van-v1", 0.2),
]


def _km(a, b):
    return math.hypot((a[0] - b[0]) * 111.0, (a[1] - b[1]) * 105.0)


def build(n_vehicles: int = 36, n_trips: int = 24, seed: int = 42):
    rnd = random.Random(seed)
    hubs = list(HUBS)
    vehicles, trips, zones, segments, routes = {}, {}, {}, {}, {}
    for h in hubs:
        for k in (1, 2):
            zones[f"{h}-B{k}"] = {"name": f"{HUBS[h]['name']} bay {k}", "capacity": 1, "hub": h,
                                  "max_vehicle_length_m": 6.0 if k == 1 else 5.0, "max_dwell_min": 30,
                                  "lat": HUBS[h]["lat"], "lon": HUBS[h]["lon"]}
    counters: dict[str, int] = {}
    for i in range(n_vehicles):
        r, acc = rnd.random(), 0.0
        cls = CLASSES[-1]
        for c in CLASSES:
            acc += c[7]
            if r <= acc:
                cls = c
                break
        prefix, typ, model, kwh, kpk, length, profile, _ = cls
        counters[prefix] = counters.get(prefix, 20 if prefix == "EV" else 10) + 1
        vid = f"{prefix}-{counters[prefix]:02d}"
        hub = hubs[i % len(hubs)]
        home = [round(HUBS[hub]["lat"] + rnd.uniform(-0.006, 0.006), 5), round(HUBS[hub]["lon"] + rnd.uniform(-0.006, 0.006), 5)]
        v = {"type": typ, "model": model, "length_m": length, "profile": profile, "home": home, "hub": hub}
        if typ == "ev":
            v |= {"usable_kwh": kwh, "kwh_per_km": kpk}
        vehicles[vid] = v
    vids = list(vehicles)
    rnd.shuffle(vids)
    for j in range(n_trips):
        vid = vids[j]
        v = vehicles[vid]
        hub = v["hub"]
        options = sorted(DROPS, key=lambda d: _km((d[1], d[2]), (HUBS[hub]["lat"], HUBS[hub]["lon"])))
        name, lat, lon = options[rnd.randint(1, 6)]
        dist = _km((lat, lon), tuple(v["home"]))
        tid, did, seg = f"TR-{30 + j}", f"DL-{40 + j}", f"SEG-{100 + j}"
        segments[seg] = {"name": f"Approach to {name} (synthetic)", "length_km": round(max(2.0, dist * 0.3), 1),
                         "baseline_speed_kph": rnd.choice([28, 32, 36, 40, 45])}
        # deadline: plan time + slack (some deliberately tight so the fleet has a realistic risk spread)
        plan_min = dist * 1.4 / 30 * 60
        slack = rnd.choice([-6, 2, 5, 8, 12, 18, 25, 30, 40])
        trips[tid] = {"delivery_id": did, "vehicle_id": vid, "deadline_min": int(max(20, plan_min + slack)),
                      "zone_id": f"{hub}-B{rnd.randint(1, 2)}", "route_segments": {seg: round(rnd.uniform(0.2, 0.45), 2)},
                      "alt_route": {"extra_km": round(rnd.uniform(1.2, 4.5), 1), "avoids": seg},
                      "customer": f"Synthetic {rnd.choice(CUSTOMERS)}, {name}", "load": rnd.choice(LOADS),
                      "remaining_km": round(dist * 1.35, 1), "service_min": rnd.choice([4, 5, 6, 8])}
        routes[vid] = {"trip": tid, "from": v["home"], "to": [lat, lon], "from_name": HUBS[hub]["name"], "to_name": name}
    return vehicles, trips, zones, segments, routes


EXTRA_VEHICLES, EXTRA_TRIPS, EXTRA_ZONES, EXTRA_SEGMENTS, EXTRA_ROUTES = build()
