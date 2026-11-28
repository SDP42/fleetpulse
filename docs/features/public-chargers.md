# Public chargers from OpenStreetMap

**Data.** `scripts/fetch_osm_chargers.py` queries the Overpass API for `amenity=charging_station` in the
Mumbai bounding box and stores a normalized file in `data/osm/` with attribution
"© OpenStreetMap contributors", license **ODbL 1.0**. It uses exponential backoff because public Overpass
servers return 502/429 under load.

**Use.** `GET /api/runs/current/vehicles/EV-07/public-chargers` and the copilot tool `public_chargers`
return the nearest real public stations. Locations only — availability is not live.
