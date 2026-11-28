# Stream engine (stages A–F)

**Problem.** GPS, CAN health, EV charge, road speed, bay occupancy and safety events arrive separately;
nobody joins them into the one thing a dispatcher cares about: *will this delivery keep its promise?*

**How it works** (`condense/fleetpulse-processor/fleetpulse_processor/engine.py`):

| Stage | What happens |
|---|---|
| A · ingest | Count, dedupe on `(run_id, event_id)` for 10 min |
| B · validate | Envelope, schema version, UTC time, numeric bounds, capacity rules → dead letter with error code, never the payload body (`validate.py`) |
| C · enrich | Join versioned vehicle profiles, route segments, bays, stations (`reference.py`) |
| D · window/correlate | Rolling 5-min windows for temperature and driving events; road/bay/charger state fanned out to affected trips; waterlogging hotspots (`hazard.py`) |
| E · predict/constrain | ETA breakdown, arrival SoC, six-factor risk, hard constraints, ranked candidates |
| F · route | `state.v1`, `alerts.v1`, `rejected.v1` with `parent_event_ids`, `rule_version`, freshness |

**Design rules.** Pure and deterministic (ADR-002); missing inputs are `null` → provisional state, never
silently zero; older versions never overwrite newer state.

**Try it.** `.venv/bin/pytest -q tests/test_engine_s1.py`

**Limits.** Five-vehicle synthetic world; free-flow speed and route shares are demo assumptions.
