"""Fetch public EV charging stations in the Mumbai region from OpenStreetMap (Overpass API).

Data © OpenStreetMap contributors, available under the Open Database License (ODbL 1.0).
Only a bounding box is sent; no user data. Respects Overpass guidance: exponential backoff on 429/502/504.

    python scripts/fetch_osm_chargers.py
"""
from __future__ import annotations

import json
import random
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter",
             "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
BBOX = (18.89, 72.77, 19.30, 73.10)  # south, west, north, east — Mumbai + Navi Mumbai
_BB = "({},{},{},{})".format(*BBOX)
QUERY = (f'[out:json][timeout:60];(node["amenity"="charging_station"]{_BB};'
         f'way["amenity"="charging_station"]{_BB};);out center tags;')
OUT = Path(__file__).resolve().parents[1] / "data" / "osm" / "mumbai_charging_stations.json"


def fetch(max_tries: int = 7) -> dict:
    delay = 5.0
    for attempt in range(max_tries):
        url = ENDPOINTS[attempt % len(ENDPOINTS)]
        req = urllib.request.Request(url, urllib.parse.urlencode({"data": QUERY}).encode(),
                                     {"User-Agent": "fleetpulse-hackathon/0.1 (educational)"})
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            print(f"attempt {attempt + 1} via {url.split('/')[2]} failed: {e}; retrying in {delay:.0f}s", file=sys.stderr)
            time.sleep(delay + random.uniform(0, 2))
            delay *= 2
    raise SystemExit("Overpass unavailable — try again later")


def normalize(raw: dict) -> list[dict]:
    out = []
    for e in raw.get("elements", []):
        lat = e.get("lat") or (e.get("center") or {}).get("lat")
        lon = e.get("lon") or (e.get("center") or {}).get("lon")
        if lat is None:
            continue
        t = e.get("tags", {})
        sockets = sorted(k.split(":")[1] for k in t if k.startswith("socket:") and k.count(":") == 1)
        out.append({"osm_id": f"{e['type']}/{e['id']}", "lat": round(lat, 6), "lon": round(lon, 6),
                    "name": t.get("name") or t.get("operator") or "Unnamed charging station",
                    "operator": t.get("operator"), "capacity": int(t["capacity"]) if str(t.get("capacity", "")).isdigit() else None,
                    "sockets": sockets, "access": t.get("access"), "fee": t.get("fee"), "opening_hours": t.get("opening_hours")})
    return out


if __name__ == "__main__":
    stations = normalize(fetch())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"source": "OpenStreetMap via Overpass API", "license": "ODbL 1.0",
                               "attribution": "© OpenStreetMap contributors", "bbox": BBOX,
                               "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                               "count": len(stations), "stations": stations}, indent=1))
    print(f"saved {len(stations)} stations → {OUT}")
