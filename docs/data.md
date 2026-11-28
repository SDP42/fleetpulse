# Data, data quality and licenses

## Synthetic data (rules §14: synthetic or licensed only)

| Generator | What it produces | Why |
|---|---|---|
| `generator/.../scenario.py` S1 | Canonical DL-17 disruption: plans, GPS every 5 s, EV + health every 30 s, road slowdown, bay occupancy, charger queues, harsh braking, monsoon rain + partner-fleet probes | Reproduces the solution concept's walkthrough exactly; seeded, deterministic |
| S1 baseline (`disruption=False`) | Same fleet, no disruptions | Measures false alerts on clean runs |
| `malformed_samples()` | Out-of-range SoC, bad latitude, over-capacity bay, unknown schema version | Proves dead-letter routing |
| `dataset.py` | 3,000 labeled scenarios with hidden ground truth | Model training and held-out evaluation (ADR-007) |

Identifiers (`EV-07`, `DL-17`, `MH01ZZ0707`, `PF-21`) are synthetic and format-only. No person,
driver identity or real location history appears anywhere.

## Data-quality rules enforced in the stream (`validate.py`)
- Envelope fields required; schema major version must be 1 (others quarantined).
- RFC 3339 timestamps with timezone, normalized to UTC; ingestion time added at the boundary.
- Bounds: lat ±90, lon ±180, SoC/percentages 0–100, non-negative speed/duration/distance, positive capacity and power.
- Consistency: occupied + held ≤ capacity; occupied ports ≤ total ports; enum checks.
- Missing measurement = `null` → provisional state; **never** silently zero.
- Dedupe on `(run_id, event_id)`; stale feeds (>2 min) treated as unknown, not available.
- Dead letters keep identifiers and error codes, never the payload body.

## Open data and services used

| Source | License | Attribution |
|---|---|---|
| OpenStreetMap (charging stations via Overpass; OSRM routing; map tiles) | ODbL 1.0 | © OpenStreetMap contributors |
| Open-Meteo forecast API | CC BY 4.0 | Weather data by Open-Meteo.com |
| BAAI/bge-small-en-v1.5 embeddings | MIT | BAAI |
| India grid emission factor (~0.716 kgCO2e/kWh) | Public (CEA CO2 baseline database) | Central Electricity Authority, illustrative |
| Tata Ace preview image (frontend) | CC BY 4.0 | ppetrickshiv / Sketchfab |

## Reference data
Vehicle profiles, segments, bays, stations and hotspots live in `reference.py`, versioned by
`CONFIG_VERSION`; every derived event carries the config and rule versions that produced it.
