# Public chargers from OpenStreetMap

**Data.** `scripts/fetch_osm_chargers.py` queries the Overpass API for `amenity=charging_station` in the
Mumbai bounding box and stores a normalized file in `data/osm/` with attribution
"© OpenStreetMap contributors", license **ODbL 1.0**. It uses exponential backoff because public Overpass
servers return 502/429 under load.

**Use.** `GET /api/runs/current/vehicles/EV-07/public-chargers` and the copilot tool `public_chargers`
return the nearest real public stations. Locations only — availability is not live.

**What OSM actually contains (fetched 28 Nov 2026).** Only **8** mapped public charging stations in the
Mumbai bounding box (Fortum, PowerGrid, Jio-BP, Mahavitaran and four unnamed), mostly without socket tags.
Coverage is sparse, which is why the scenario's own charging logic still uses the synthetic STN-A/STN-B
with known connectors and queues, and OSM stations are shown as additional public options.

**Routed lookup.** `GET /api/runs/current/vehicles/EV-07/public-chargers/routed` adds real road distance and
free-flow time from OSRM, e.g. 8.3 km straight-line → 12.2 km / 12.7 min by road.
