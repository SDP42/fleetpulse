"""Fetch real road geometries for the synthetic fleet's trips from the public OSRM server (OpenStreetMap data, ODbL).

Saved to data/routes/mumbai_routes.json and used by the generator so vans move along real streets. Low volume
(one request per trip), cached in the repo; re-run only when trips change.

    python scripts/fetch_routes.py
"""
from __future__ import annotations

import json
import time
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "data" / "routes" / "mumbai_routes.json"
# Synthetic trips: start (van position at 10:00) → drop point. Place names are locality context only.
TRIPS = {
    "EV-07": {"trip": "TR-09", "from": [19.1176, 72.9060], "to": [19.0596, 72.8656], "from_name": "Powai", "to_name": "Bandra Kurla Complex"},
    "EV-03": {"trip": "TR-11", "from": [19.1136, 72.8697], "to": [19.0860, 72.9081], "from_name": "Andheri East", "to_name": "Ghatkopar"},
    "EV-05": {"trip": "TR-14", "from": [19.0771, 72.9986], "to": [19.0522, 72.9005], "from_name": "Vashi", "to_name": "Chembur"},
    "EV-02": {"trip": None, "from": [19.0420, 72.8640], "to": [19.0596, 72.8656], "from_name": "Sion depot", "to_name": "Bandra Kurla Complex"},
    "V-03": {"trip": None, "from": [19.0176, 72.8562], "to": [19.0420, 72.8640], "from_name": "Wadala", "to_name": "Sion depot"},
}


def osrm(a, b, alternatives=False):
    url = (f"https://router.project-osrm.org/route/v1/driving/{a[1]},{a[0]};{b[1]},{b[0]}"
           f"?overview=full&geometries=geojson&alternatives={'true' if alternatives else 'false'}")
    req = urllib.request.Request(url, headers={"User-Agent": "fleetpulse-hackathon/0.1 (educational, low volume)"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "condense" / "fleetpulse-processor"))
    from fleetpulse_processor.fleet_scale import EXTRA_ROUTES
    TRIPS.update(EXTRA_ROUTES)
    old = json.loads(OUT.read_text())["routes"] if OUT.exists() else {}
    out = {"source": "OSRM demo server over OpenStreetMap", "license": "ODbL 1.0", "attribution": "© OpenStreetMap contributors",
           "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "routes": {}}
    for vid, t in TRIPS.items():
        if vid in old and old[vid]["from"] == t["from"] and old[vid]["to"] == t["to"]:
            out["routes"][vid] = old[vid]  # unchanged: keep cached geometry, don't re-hit the demo server
            continue
        d = osrm(t["from"], t["to"])
        r = d["routes"][0]
        out["routes"][vid] = {**t, "distance_km": round(r["distance"] / 1000, 2), "duration_min": round(r["duration"] / 60, 1),
                              "coords": [[round(lat, 6), round(lon, 6)] for lon, lat in r["geometry"]["coordinates"]]}
        print(vid, out["routes"][vid]["distance_km"], "km", len(out["routes"][vid]["coords"]), "points")
        time.sleep(1.2)
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    print("saved", OUT)
