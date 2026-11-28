"""Route comparison on real roads with live conditions, plus navigation hand-off links.

OSRM (public demo server, OpenStreetMap data, ODbL) returns up to three real alternatives from the van's live
position to its drop point. Each is re-scored with what the stream knows now: congestion on the monitored segment,
active waterlogging hotspots near the path, rain, and battery at arrival vs the reserve. Hand-off links open the
same path in Google Maps (a waypoint forces the route), Apple Maps or Waze — no keys needed.
"""
from __future__ import annotations

import json
import math
import time
import urllib.parse
from functools import lru_cache
from typing import Any

import httpx

from fleetpulse_processor.hazard import distance_m
from fleetpulse_processor.reference import HOTSPOTS, RESERVE_PCT, VEHICLES
from fleetpulse_processor.risk import arrival_soc

from .. import ROOT
from ..simulator import sim

OSRM = "https://router.project-osrm.org/route/v1/driving"
UA = {"User-Agent": "fleetpulse-hackathon/0.1 (educational, low volume)"}
ROUTES_FILE = ROOT / "data" / "routes" / "mumbai_routes.json"
_cache: dict[tuple, tuple[float, Any]] = {}


@lru_cache(maxsize=1)
def planned() -> dict:
    return json.loads(ROUTES_FILE.read_text()) if ROUTES_FILE.exists() else {"routes": {}}


def segment_anchor(vid: str = "EV-07") -> tuple[float, float] | None:
    """SEG-12 = the stretch about a quarter along EV-07's planned route (synthetic mapping of the monitored segment)."""
    r = planned()["routes"].get(vid)
    if not r:
        return None
    c = r["coords"][len(r["coords"]) // 4]
    return c[0], c[1]


def _osrm(a: tuple[float, float], b: tuple[float, float]) -> list[dict]:
    key = (round(a[0], 3), round(a[1], 3), round(b[0], 4), round(b[1], 4))
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < 600:
        return hit[1]
    r = httpx.get(f"{OSRM}/{a[1]},{a[0]};{b[1]},{b[0]}",
                  params={"alternatives": 3, "overview": "full", "geometries": "geojson", "steps": "true"},
                  headers=UA, timeout=10)
    r.raise_for_status()
    routes = r.json()["routes"]
    _cache[key] = (time.time(), routes)
    return routes


def _near(coords: list[list[float]], lat: float, lon: float, radius_m: float) -> bool:
    return any(distance_m(lat, lon, c[1], c[0]) <= radius_m for c in coords[::3])


def nav_links(origin: tuple[float, float], dest: tuple[float, float], via: tuple[float, float] | None) -> dict[str, str]:
    q = {"api": "1", "origin": f"{origin[0]},{origin[1]}", "destination": f"{dest[0]},{dest[1]}",
         "travelmode": "driving", "dir_action": "navigate"}
    if via:
        q["waypoints"] = f"{via[0]},{via[1]}"
    return {"google": "https://www.google.com/maps/dir/?" + urllib.parse.urlencode(q, safe=","),
            "apple": f"https://maps.apple.com/?saddr={origin[0]},{origin[1]}&daddr={dest[0]},{dest[1]}&dirflg=d",
            "waze": f"https://waze.com/ul?ll={dest[0]},{dest[1]}&navigate=yes"}


def _step_text(s: dict) -> str:
    m = s.get("maneuver", {})
    kind, mod, name = m.get("type", ""), m.get("modifier", ""), s.get("name") or "the road"
    if kind == "depart":
        return f"Head out on {name}"
    if kind == "arrive":
        return "Arrive at the drop point"
    if kind in ("turn", "end of road", "fork", "on ramp", "off ramp"):
        return f"{(mod or 'continue').capitalize()} onto {name}"
    if kind in ("roundabout", "rotary"):
        return f"Take the roundabout onto {name}"
    if kind == "merge":
        return f"Merge onto {name}"
    return f"Continue on {name}"


def bearing(a: tuple[float, float], b: tuple[float, float]) -> float:
    la1, la2, dl = math.radians(a[0]), math.radians(b[0]), math.radians(b[1] - a[1])
    y = math.sin(dl) * math.cos(la2)
    x = math.cos(la1) * math.sin(la2) - math.sin(la1) * math.cos(la2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def compare(vehicle_id: str) -> dict[str, Any]:
    plan = planned()["routes"].get(vehicle_id)
    if not plan:
        raise LookupError("no planned route for this vehicle")
    st = sim.processor.vehicles.get(vehicle_id, {})
    gps = st.get("gps") or {"lat": plan["from"][0], "lon": plan["from"][1]}
    origin, dest = (gps["lat"], gps["lon"]), (plan["to"][0], plan["to"][1])
    try:
        raw, source = _osrm(origin, dest), "osrm"
    except (httpx.HTTPError, KeyError, ValueError):
        raw = [{"distance": plan["distance_km"] * 1000, "duration": plan.get("duration_min", 20) * 60,
                "geometry": {"coordinates": [[c[1], c[0]] for c in plan["coords"]]}, "legs": [{"steps": []}]}]
        source = "cached plan (OSRM unreachable)"
    seg = segment_anchor()
    road = sim.processor.roads.get("SEG-12")
    ratio = (road["mean_speed_kph"] / road["baseline_speed_kph"]) if road else 1.0
    rain = sim.processor.hazards.rain_mm_h
    active = [HOTSPOTS[h] for h in sim.processor.hazards.active]
    ev, ref = st.get("ev"), VEHICLES.get(vehicle_id, {})
    out = []
    for i, r in enumerate(raw):
        coords = r["geometry"]["coordinates"]
        km, base_min = r["distance"] / 1000, r["duration"] / 60
        reasons, mult = [], 1.0
        if seg and ratio < 0.8 and _near(coords, seg[0], seg[1], 700):
            mult += 0.3 * (1 / max(ratio, 0.2) - 1)
            reasons.append(f"Congested segment SEG-12 at {ratio:.0%} of normal speed")
        flooded = [h["name"] for h in active if _near(coords, h["lat"], h["lon"], h["radius_m"])]
        if flooded:
            mult += 0.8
            reasons.append("Passes flooded hotspot: " + ", ".join(flooded))
        if rain >= 10:
            mult += min(0.3, rain * 0.006)
            reasons.append(f"Rain {rain:.0f} mm/h")
        soc = None
        if ref.get("type") == "ev" and ev:
            soc = round(arrival_soc(ev["usable_kwh"], ev["soc_pct"], km, ev["kwh_per_km"]), 1)
            if soc < RESERVE_PCT:
                reasons.append(f"Arrives at {soc}% battery, below the {RESERVE_PCT:.0f}% reserve")
        steps = [{"instruction": _step_text(s), "distance_m": round(s["distance"]), "name": s.get("name") or ""}
                 for s in (r.get("legs") or [{}])[0].get("steps", [])][:40]
        via = coords[len(coords) // 2]
        out.append({"id": f"route-{i + 1}", "label": "Fastest on paper" if i == 0 else f"Alternative {i}",
                    "distance_km": round(km, 2), "free_flow_min": round(base_min, 1), "live_min": round(base_min * mult, 1),
                    "arrival_soc_pct": soc, "feasible": soc is None or soc >= RESERVE_PCT, "conditions": reasons,
                    "flooded": bool(flooded), "geometry": coords, "steps": steps,
                    "nav": nav_links(origin, dest, (via[1], via[0]))})
    best = min((x for x in out if x["feasible"]), key=lambda x: x["live_min"], default=None)
    for x in out:
        x["recommended"] = best is not None and x["id"] == best["id"]
    return {"vehicle_id": vehicle_id, "trip_id": plan.get("trip"), "from": plan["from_name"], "to": plan["to_name"],
            "origin": origin, "destination": dest, "source": source, "routes": out,
            "attribution": "Routing © OpenStreetMap contributors (ODbL) via OSRM",
            "note": "Live minutes = OSRM free-flow time adjusted by live congestion, flood and rain evidence."}
