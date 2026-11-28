"""Real, free, openly licensed services FleetPulse connects to.

* Open-Meteo forecast API — live weather (no key; data CC BY 4.0, attribution "Weather data by Open-Meteo.com").
* OSRM public demo server — road routing over OpenStreetMap data (ODbL); light, cached use only per its policy.

Both are cached and fail soft: when unreachable, callers get an explicit `source: "fallback"` result.
"""
from __future__ import annotations

import math
import time
from typing import Any

import httpx

OPEN_METEO = "https://api.open-meteo.com/v1/forecast"
OSRM = "https://router.project-osrm.org/route/v1/driving"
UA = {"User-Agent": "fleetpulse-hackathon/0.1 (educational, low volume)"}
_cache: dict[tuple, tuple[float, Any]] = {}


def _cached(key: tuple, ttl: float, fn):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    val = fn()
    _cache[key] = (time.time(), val)
    return val


def weather(lat: float, lon: float) -> dict[str, Any]:
    def go():
        try:
            r = httpx.get(OPEN_METEO, params={"latitude": lat, "longitude": lon, "timezone": "Asia/Kolkata",
                                              "current": "precipitation,rain,temperature_2m,apparent_temperature,weather_code,wind_speed_10m",
                                              "hourly": "precipitation", "forecast_days": 1}, headers=UA, timeout=8)
            r.raise_for_status()
            d = r.json()
            cur = d["current"]
            nxt = [p for p in d["hourly"]["precipitation"][:24] if p is not None]
            return {"source": "open-meteo", "license": "CC BY 4.0", "attribution": "Weather data by Open-Meteo.com",
                    "time_local": cur["time"], "rain_mm_h": cur.get("rain") or cur.get("precipitation") or 0.0,
                    "temperature_c": cur.get("temperature_2m"), "apparent_c": cur.get("apparent_temperature"), "wind_kmh": cur.get("wind_speed_10m"),
                    "weather_code": cur.get("weather_code"), "max_hourly_precip_next_24h": max(nxt) if nxt else None}
        except (httpx.HTTPError, KeyError, ValueError) as e:
            return {"source": "fallback", "error": type(e).__name__, "rain_mm_h": None}
    return _cached(("wx", round(lat, 2), round(lon, 2)), 600, go)


def _haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def route(a: tuple[float, float], b: tuple[float, float]) -> dict[str, Any]:
    """Road distance/duration between (lat, lon) points."""
    def go():
        try:
            r = httpx.get(f"{OSRM}/{a[1]},{a[0]};{b[1]},{b[0]}", params={"overview": "simplified", "geometries": "geojson"},
                          headers=UA, timeout=8)
            r.raise_for_status()
            rt = r.json()["routes"][0]
            return {"source": "osrm", "license": "ODbL (OpenStreetMap data)", "distance_km": round(rt["distance"] / 1000, 2),
                    "free_flow_min": round(rt["duration"] / 60, 1), "geometry": rt.get("geometry")}
        except (httpx.HTTPError, KeyError, IndexError, ValueError) as e:
            km = _haversine_km(a, b) * 1.35  # typical urban detour factor
            return {"source": "fallback", "error": type(e).__name__, "distance_km": round(km, 2),
                    "free_flow_min": round(km / 30 * 60, 1), "geometry": None}
    return _cached(("rt", round(a[0], 4), round(a[1], 4), round(b[0], 4), round(b[1], 4)), 3600, go)


def air_quality(lat: float, lon: float) -> dict[str, Any]:
    """Live air quality (Open-Meteo CAMS, CC BY 4.0, no key)."""
    def go():
        try:
            r = httpx.get("https://air-quality-api.open-meteo.com/v1/air-quality",
                          params={"latitude": lat, "longitude": lon, "current": "pm2_5,pm10,us_aqi"}, headers=UA, timeout=8)
            r.raise_for_status()
            c = r.json()["current"]
            return {"source": "open-meteo-aq", "pm2_5": c.get("pm2_5"), "pm10": c.get("pm10"), "us_aqi": c.get("us_aqi")}
        except (httpx.HTTPError, KeyError, ValueError) as e:
            return {"source": "fallback", "error": type(e).__name__}
    return _cached(("aq", round(lat, 2), round(lon, 2)), 900, go)


def tide(lat: float, lon: float) -> dict[str, Any]:
    """Live sea level (tide) off Mumbai: Open-Meteo Marine API, CC BY 4.0, no key. Hourly sea_level_height_msl (m)."""
    def go():
        try:
            r = httpx.get("https://marine-api.open-meteo.com/v1/marine",
                          params={"latitude": lat, "longitude": lon, "hourly": "sea_level_height_msl", "timezone": "Asia/Kolkata", "forecast_days": 2},
                          headers=UA, timeout=8)
            r.raise_for_status()
            h = r.json()["hourly"]
            import time as _t
            now = _t.strftime("%Y-%m-%dT%H:00", _t.gmtime(_t.time() + 19800))
            i = next((k for k, t in enumerate(h["time"]) if t >= now), 0)
            vals = [v for v in h["sea_level_height_msl"] if v is not None]
            day = [v for v in h["sea_level_height_msl"][i:i + 24] if v is not None] or vals
            nxt = [v for v in h["sea_level_height_msl"][i:i + 3] if v is not None]
            return {"source": "open-meteo-marine", "license": "CC BY 4.0", "attribution": "Weather data by Open-Meteo.com (Copernicus Marine)",
                    "observed_local": h["time"][i], "now_m": h["sea_level_height_msl"][i], "next2h_max_m": max(nxt) if nxt else None,
                    "day_min_m": min(day), "day_max_m": max(day), "series": [{"t": t[11:16], "m": v} for t, v in zip(h["time"][i:i + 24], h["sea_level_height_msl"][i:i + 24])]}
        except (httpx.HTTPError, KeyError, ValueError, IndexError) as e:
            return {"source": "fallback", "error": type(e).__name__}
    return _cached(("tide", round(lat, 2), round(lon, 2)), 900, go)
