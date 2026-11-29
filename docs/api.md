# API reference

Generated from the FastAPI app (`backend/app/main.py`); interactive docs at `http://localhost:8000/docs`.
`{r}` accepts a run ID or `current`. Partner clones under `/sandbox` are described in [features/integrations.md](features/integrations.md).

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/ai/anomalies` | IsolationForest health anomaly score per vehicle |
| POST | `/api/ai/copilot` | Ask the ops copilot (agentic RAG + SQL); returns answer, tool trace, engine |
| GET | `/api/ai/playbook` | Hybrid search over the dispatcher playbook |
| GET | `/api/automation/policy` | Automation catalogue with tiers and escalation rules |
| GET | `/api/automation/runs` | Automation decisions for the current run (status summary + items) |
| POST | `/api/automation/runs/{item_id}` | Approve / reject a pending item, or undo one in its window |
| GET | `/api/export/fleet.geojson` | Vehicles, hotspots and stations as GeoJSON |
| GET | `/api/export/service-bookings.ics` | Dealer bookings as an iCalendar feed |
| GET | `/api/health` | Liveness, simulator status, WebSocket clients |
| GET | `/api/integrations` | Integration registry and partner-sandbox activity |
| GET | `/api/integrations/route` | Real road route (OSRM) from a vehicle to a zone/station/hotspot |
| GET | `/api/integrations/weather` | Live weather from Open-Meteo |
| POST | `/api/integrations/weather/inject` | Feed the current real rain reading into the running pipeline as a weather.rain event. |
| GET | `/api/metrics` | JSON counters: processor, topics, simulator |
| GET | `/api/ml/metrics` | Held-out model evaluation |
| GET | `/api/prometheus` | Prometheus text metrics (also at /metrics) |
| GET | `/api/runs/current/vehicles/{vehicle_id}/public-chargers/routed` | Nearest OSM public chargers with real road distance/time from OSRM. |
| POST | `/api/runs/{r}/actions` | Dispatcher command (202; 409 stale; 422 infeasible; idempotent request_id) |
| GET | `/api/runs/{r}/city/hazards` | Anonymised waterlogging feed for the city |
| GET | `/api/runs/{r}/events` | Recent events, optionally by topic |
| GET | `/api/runs/{r}/fleet` | Snapshot: trips (with ML), vehicles, open cases, zones, stations, cursor |
| GET | `/api/runs/{r}/planning/surge` | Festival-surge Monte-Carlo digital twin |
| GET | `/api/runs/{r}/trips/{trip_id}` | Trip state, ML second opinion, actions, alerts |
| GET | `/api/runs/{r}/trips/{trip_id}/carbon` | GLEC-style carbon ledger |
| GET | `/api/runs/{r}/trips/{trip_id}/counterfactual` | What-if replay of decisions and decision timing |
| GET | `/api/runs/{r}/trips/{trip_id}/cpo-request` | OCPI-style charger slot proposal |
| GET | `/api/runs/{r}/trips/{trip_id}/customer-message` | Proactive customer ETA message (en/hi/mr) |
| GET | `/api/runs/{r}/trips/{trip_id}/evidence-pack` | Sealed SLA dispute evidence pack |
| GET | `/api/runs/{r}/trips/{trip_id}/ewaybill` | E-way bill Part-B draft after reassignment |
| GET | `/api/runs/{r}/trips/{trip_id}/lineage` | Input → stage → output lineage for the current trip state (from parent_event_ids). |
| GET | `/api/runs/{r}/trips/{trip_id}/timeline` | Evidence timeline for a trip |
| GET | `/api/runs/{r}/vehicles/{vehicle_id}/battery-certificate` | Battery usage certificate for lessors |
| GET | `/api/runs/{r}/vehicles/{vehicle_id}/fair-score` | Context-normalised driver fair-score |
| GET | `/api/runs/{r}/vehicles/{vehicle_id}/fnol` | Insurer first-notice-of-loss packet |
| GET | `/api/runs/{r}/vehicles/{vehicle_id}/public-chargers` | Nearest OSM public chargers |
| GET | `/api/runs/{r}/vehicles/{vehicle_id}/warranty` | OEM warranty pre-assessment |
| POST | `/api/sim` | Simulator control: pause, resume, reset, baseline, speed, malformed |
| GET | `/api/trace/{trace_id}` | Follow one input through the pipeline: raw event → derived state/alert that cites it. |
| WS | `/api/ws/changes` | WebSocket change stream (cursor, replay buffer, reset on gap) |
| GET | `/api/zones` | Loading-zone reference data |
| GET | `/metrics` | Prometheus scrape endpoint |
| POST | `/sandbox/city/v1/alerts` | Clone: city control-room alert inbox |
| POST | `/sandbox/dealer/v1/bookings` | Clone: dealer service booking |
| POST | `/sandbox/ewaybill/v1.03/ewayapi/VEHEWB` | Clone: NIC e-way bill Part-B vehicle update |
| POST | `/sandbox/insurer/v1/fnol` | Clone: insurer FNOL intake |
| POST | `/sandbox/messaging/v1/messages` | Clone: SMS/WhatsApp-style messaging gateway |
| POST | `/sandbox/ocpi/2.2.1/commands/CANCEL_RESERVATION` | Clone: OCPI 2.2.1 cancel reservation |
| POST | `/sandbox/ocpi/2.2.1/commands/RESERVE_NOW` | Clone: OCPI 2.2.1 ReserveNow |
| POST | `/sandbox/yard/v1/holds` | Clone: bay & yard manager hold (conflict-aware) |
| GET | `/sandbox/{kind}/inbox` | What a partner clone has received |


## Pipeline status (v2)

| Method | Path | Returns |
|---|---|---|
| GET | `/api/pipeline/live` | transform-reported `pipeline.metrics` (per runtime), per-topic end offsets, consumer-group lag/members, and the status below |
| GET | `/api/health` → `pipeline` | `{state: live|degraded|failover|local, label, reason, age_s, runtime, processor_lag, processor_members}` |

See [features/pipeline-status.md](features/pipeline-status.md).

## Stream operations (glass-cockpit round)

| Method | Path | Returns |
|---|---|---|
| GET | `/api/pipeline/topology` | sources, transforms (topics, consumer group, state, runtime, latest metrics), topics with counts, consumer groups, `rates` (per-topic and per-partner rates now plus 3 min of 2 s history); feeds `/flow` |
| GET | `/api/stream-quality` | latest `quality.scorecard`, recent `quality.drift` alerts, where fleetpulse-quality runs, every input source with records checked, rejects per error code, scorecard history, the stage-B data contract, and the inject preview |
| POST | `/api/stream-quality/inject` | queues the generator's malformed samples through the real path (raw topic → stage B → rejected.v1) |
| GET | `/api/notary` | sealed checkpoints (newest first, without leaves), chain head, records sealed, chain linkage |
| GET | `/api/notary/{seq}/verify?h=` | re-hashes every leaf from the event log: `{ok, root_ok, hash_ok, leaves[{status: match, mismatch or missing}]}` |
| GET | `/api/notary/{seq}/leaves?h=` | the canonical JSON of every sealed record, for independent recomputation in the browser |
| POST | `/api/ai/copilot` | also returns `intent`, `intent_label`, `confidence`, `entities`, `followups[]`, `link` from the offline intent engine |
| GET | `/api/runs/{run}/events/{event_id}` | one event as received plus the derived states/alerts that cite it (X-Ray inspector) |

## Sandbox clones (v2)

| Method | Path | Returns |
|---|---|---|
| GET | `/api/clones` | every clone with consumer group, lag, records received and delivery path |
| GET | `/api/clones/{name}` | the clone's board (items from `partner.request`), recent replies |
| POST | `/api/clones/{name}/act` | `{request_id, subject, verb, data}` → injects `partner.<party>.<verb>` into raw.ops.v1 (idempotent) |
| GET | `/api/insights/history` | on-time % and input records per simulated minute, rebuilt from the event log (seeds BI charts) |
| GET | `/api/city/pulse` | pulse-city outputs for this run (flood risk, Cargo Shield, welfare) + live tide curve |
| GET | `/api/impact` | Impact Scorecard: late minutes, ₹ and kg CO₂ avoided per approved decision vs "continue and wait", first attempts saved |
| GET | `/api/emergency` | Golden-Hour incidents from pulse-city with hospital, clock, corridor and the vans asked to yield |
| GET | `/api/exchange` | Charge Exchange: live order book ranked by need, recent fills, late minutes saved vs first-come-first-served |
| GET | `/api/warroom/candidates` | the eight highest-risk deliveries to convene the War Room on |
| POST | `/api/warroom/{trip_id}` | run the five-agent debate; publishes each `agent.turn` on workflow.v1; returns turns, votes and one proposal |
