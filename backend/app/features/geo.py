"""Open reference data: public EV chargers from OpenStreetMap (ODbL), used to ground charging advice."""
from __future__ import annotations

import json
from functools import lru_cache

from fleetpulse_processor.hazard import distance_m

from .. import ROOT

OSM_FILE = ROOT / "data" / "osm" / "mumbai_charging_stations.json"


@lru_cache(maxsize=1)
def _stations() -> dict:
    if not OSM_FILE.exists():
        return {"stations": [], "license": "ODbL 1.0", "missing": True}
    return json.loads(OSM_FILE.read_text())


def nearest_chargers(lat: float, lon: float, k: int = 5) -> dict:
    data = _stations()
    rows = sorted(({**s, "distance_km": round(distance_m(lat, lon, s["lat"], s["lon"]) / 1000, 2)}
                   for s in data["stations"]), key=lambda s: s["distance_km"])[:k]
    return {"origin": {"lat": lat, "lon": lon}, "stations": rows, "dataset_size": len(data["stations"]),
            "attribution": "© OpenStreetMap contributors (ODbL 1.0)",
            "note": "Public locations from OSM; availability and compatibility are not live — verify with the operator."
            if rows else "OSM dataset not downloaded yet: run scripts/fetch_osm_chargers.py"}
