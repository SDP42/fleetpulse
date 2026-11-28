"""Geo API for the map apps: world layers, live positions with heading, route comparison, live weather."""
from fastapi import APIRouter, HTTPException

from fleetpulse_processor.reference import HOTSPOTS, STATIONS, VEHICLES, ZONES

from ..features import geo, routing
from ..integrations.realworld import weather
from ..simulator import sim

router = APIRouter(prefix="/api/geo")
ZONE_COORDS = {"Z-1": [19.0596, 72.8656], "Z-2": [19.0604, 72.8668]}


@router.get("/world")
def world():
    """Static map layers: planned real-road routes, drop bays, stations, hotspots, OSM public chargers."""
    p = routing.planned()
    return {"routes": {vid: {k: r.get(k) for k in ("trip", "from", "to", "from_name", "to_name", "distance_km", "coords")}
                       for vid, r in p["routes"].items()},
            "zones": [{"id": z, **ZONES[z], "lat": c[0], "lon": c[1]} for z, c in ZONE_COORDS.items()],
            "stations": [{"id": k, **v} for k, v in STATIONS.items()],
            "hotspots": [{"id": k, **v} for k, v in HOTSPOTS.items()],
            "public_chargers": geo.nearest_chargers(19.076, 72.877, 20)["stations"],
            "segment_anchor": routing.segment_anchor(),
            "attribution": "© OpenStreetMap contributors · routing OSRM · weather Open-Meteo"}


@router.get("/live")
def live():
    """Live positions with heading (from the last two GPS fixes), speed, battery and active hazards."""
    out = []
    for vid, ref in VEHICLES.items():
        st = sim.processor.vehicles.get(vid, {})
        g, prev = st.get("gps"), st.get("prev_gps")
        lat, lon = (g["lat"], g["lon"]) if g else (ref["home"][0], ref["home"][1])
        heading = None
        # Only trust a bearing when the van actually moved (> ~12 m) and isn't crawling; otherwise GPS jitter
        # produces random directions. None tells the map to keep the last good heading.
        if g and prev and (g.get("speed_kph") or 0) >= 3:
            moved_m = (((lat - prev["lat"]) * 111_000) ** 2 + ((lon - prev["lon"]) * 105_000) ** 2) ** 0.5
            if moved_m > 12:
                heading = round(routing.bearing((prev["lat"], prev["lon"]), (lat, lon)))
        trip_id = next((k for k, t in sim.processor.trips.items() if t["vehicle_id"] == vid), None)
        out.append({"vehicle_id": vid, "type": ref["type"], "lat": lat, "lon": lon, "heading": heading,
                    "speed_kph": (g or {}).get("speed_kph", 0), "soc_pct": (st.get("ev") or {}).get("soc_pct"),
                    "battery_temp_c": (st.get("ev") or {}).get("battery_temp_c"),
                    "engine_temp_c": (st.get("health") or {}).get("engine_temp_c"), "trip_id": trip_id})
    return {"clock_ist": sim.status()["clock_ist"], "vehicles": out,
            "hazards": [{"id": k, **v} for k, v in sim.processor.hazards.active.items()],
            "rain_mm_h": sim.processor.hazards.rain_mm_h}


@router.get("/compare/{vehicle_id}")
def compare(vehicle_id: str):
    """Real alternative routes for a van, scored with live congestion, floods, rain and battery, plus nav links."""
    try:
        return routing.compare(vehicle_id.upper())
    except LookupError as e:
        raise HTTPException(404, str(e)) from None


@router.get("/weather")
def live_weather():
    """Live Mumbai weather from Open-Meteo (CC BY 4.0)."""
    return weather(19.076, 72.879)
