# API reference

Generated from the FastAPI app (`backend/app/main.py`). Interactive docs: `http://localhost:8000/docs`.
`{r}` accepts a run ID or `current`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/ai/anomalies` |  |
| POST | `/api/ai/copilot` |  |
| GET | `/api/ai/playbook` |  |
| GET | `/api/automation/policy` |  |
| GET | `/api/automation/runs` |  |
| POST | `/api/automation/runs/{item_id}` |  |
| GET | `/api/export/fleet.geojson` |  |
| GET | `/api/export/service-bookings.ics` |  |
| GET | `/api/health` |  |
| GET | `/api/integrations` |  |
| GET | `/api/integrations/route` |  |
| GET | `/api/integrations/weather` |  |
| POST | `/api/integrations/weather/inject` | Feed the current real rain reading into the running pipeline as a weather.rain event. |
| GET | `/api/metrics` |  |
| GET | `/api/ml/metrics` |  |
| GET | `/api/prometheus` |  |
| GET | `/api/runs/current/vehicles/{vehicle_id}/public-chargers/routed` | Nearest OSM public chargers with real road distance/time from OSRM. |
| POST | `/api/runs/{r}/actions` |  |
| GET | `/api/runs/{r}/city/hazards` |  |
| GET | `/api/runs/{r}/events` |  |
| GET | `/api/runs/{r}/fleet` |  |
| GET | `/api/runs/{r}/planning/surge` |  |
| GET | `/api/runs/{r}/trips/{trip_id}` |  |
| GET | `/api/runs/{r}/trips/{trip_id}/carbon` |  |
| GET | `/api/runs/{r}/trips/{trip_id}/counterfactual` |  |
| GET | `/api/runs/{r}/trips/{trip_id}/cpo-request` |  |
| GET | `/api/runs/{r}/trips/{trip_id}/customer-message` |  |
| GET | `/api/runs/{r}/trips/{trip_id}/evidence-pack` |  |
| GET | `/api/runs/{r}/trips/{trip_id}/ewaybill` |  |
| GET | `/api/runs/{r}/trips/{trip_id}/lineage` | Input → stage → output lineage for the current trip state (from parent_event_ids). |
| GET | `/api/runs/{r}/trips/{trip_id}/timeline` | Evidence timeline: inputs that touched this trip plus derived alerts, oldest first. |
| GET | `/api/runs/{r}/vehicles/{vehicle_id}/battery-certificate` |  |
| GET | `/api/runs/{r}/vehicles/{vehicle_id}/fair-score` |  |
| GET | `/api/runs/{r}/vehicles/{vehicle_id}/fnol` |  |
| GET | `/api/runs/{r}/vehicles/{vehicle_id}/public-chargers` |  |
| GET | `/api/runs/{r}/vehicles/{vehicle_id}/warranty` |  |
| POST | `/api/sim` |  |
| GET | `/api/trace/{trace_id}` | Follow one input through the pipeline: raw event → derived state/alert that cites it. |
| WS | `/api/ws/changes` |  |
| GET | `/api/zones` |  |
| GET | `/metrics` |  |
| POST | `/sandbox/city/v1/alerts` |  |
| POST | `/sandbox/dealer/v1/bookings` |  |
| POST | `/sandbox/ewaybill/v1.03/ewayapi/VEHEWB` |  |
| POST | `/sandbox/insurer/v1/fnol` |  |
| POST | `/sandbox/messaging/v1/messages` |  |
| POST | `/sandbox/ocpi/2.2.1/commands/CANCEL_RESERVATION` |  |
| POST | `/sandbox/ocpi/2.2.1/commands/RESERVE_NOW` |  |
| POST | `/sandbox/yard/v1/holds` |  |
| GET | `/sandbox/{kind}/inbox` |  |
