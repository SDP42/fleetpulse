# FleetPulse architecture

![FleetPulse architecture](images/architecture.png)

**Condense workspace (29 Nov 2026): 8 of 10 connectors, all running.** Inputs: `probe-telematics`, `fleet-sim-2`
(Data Simulators), `open-meteo-feed` (custom). Transforms: `fleetpulse-processor-v2`, `pulse-city-v2`,
`fleetpulse-quality`, `fleetpulse-notary`. Output: `partner-gateway` (custom). Budget and status:
[`condense/connectors.json`](../condense/connectors.json). The ASCII view below shows the processor in detail.

```
 SOURCES                         CONDENSE-MANAGED KAFKA (prefix outliers_, 9 of 10 topics)     CONDENSE WORKSPACE
 ┌──────────────────────────┐    ┌─────────────────────────┐                                   ┌──────────────────────────────────────┐
 │ generator (41 vans, S1)  ├───►│ raw.vehicle.v1          ├──────────────────────────────────►│ fleetpulse-processor (custom app)    │
 │ driver app · customer    ├───►│ raw.ops.v1   ◄──────────┼── partner.<party>.<verb> replies  │  A ingest → B validate (+partner.*)  │
 │ Scenario Lab · ⌘K        │    │ raw.infra.v1            │                                   │  C enrich → D window/correlate       │
 │ Open-Meteo (live, 3 min) ├───►│ raw.context.v1          │                                   │  E risk · constraints · partner facts│
 └──────────────────────────┘    └─────────────────────────┘                                   │  F route: state · alerts · rejected  │
                                                                                                │    + partner.request fan-out         │
                                 ┌─────────────────────────┐◄──────────────────────────────────┤    + pipeline.metrics every 5 s      │
                                 │ state.v1 (trip.state,   │                                   └──────────────────────────────────────┘
                                 │   pipeline.metrics)     │
                                 │ alerts.v1 · rejected.v1 │
                                 │ workflow.v1 (partner.   │──► outliers_clone-voltgrid-v1 … clone-eway-v1  (7 consumer groups)
                                 │   request, automation)  │
                                 │ ml.v1                   │
                                 └───────────┬─────────────┘
                                             │ outliers_app-state-v1 (direct-assign at live end)
                                             ▼
 ┌────────────────────────────────────────────────────────────┐      ┌───────────────────────────────────────────────┐
 │ backend/ FastAPI: projector → SQL (event_log, projections, │─────►│ landing/ React apps                           │
 │ clone boards, ledger) · REST · WebSocket /api/ws/changes   │      │ /hub (three.js Condense core) /ops /command   │
 │ pipeline status + /api/pipeline/live (offsets, group lag)  │      │ /city /energy (deck.gl City Twin, 3D OSM)     │
 │ AI: copilot (Claude, read-only tools), ML second opinion   │      │ /theatre /xray /c/<clone> /driver /track …    │
 │ failover: same processor code in-process when no output    │      └───────────────────────────────────────────────┘
 └────────────────────────────────────────────────────────────┘
 External (free, licensed): Open-Meteo (CC BY 4.0) · OSRM + OpenStreetMap/Overpass + OpenFreeMap tiles (ODbL) · GDELT · Claude API (optional)
```

## Principles

* **Condense is operationally essential.** Validation, normalization, enrichment, windowing,
  correlation, risk scoring and routing run inside the Condense-deployed transform. The backend only
  *consumes* decisions and records dispatcher commands.
* **Sandbox only.** All vehicles, roads, bays, chargers and drivers are synthetic. No real vehicle
  or infrastructure control.
* **Human in the loop.** Every recommendation has `requires_human_review=true`.

## Kafka topic budget (9 of 10, created in the Condense portal with prefix `outliers_`)

| Topic | Key | Producer → Consumer |
|---|---|---|
| `outliers_raw.vehicle.v1` | vehicle_id | generator / driver app → transform |
| `outliers_raw.ops.v1` | vehicle_id | plans, dispatcher + customer actions → transform |
| `outliers_raw.infra.v1` | entity_id | roads, bays, chargers → transform |
| `outliers_raw.context.v1` | area | live weather (Open-Meteo), lab, context feeds → transform |
| `outliers_state.v1` | vehicle_id | transform → app (trip state, options, lineage) |
| `outliers_alerts.v1` | vehicle_id / hotspot | transform → app, automation |
| `outliers_workflow.v1` | rule:target | automation engine → any consumer (decisions, approvals, partner calls) |
| `outliers_ml.v1` | trip_id | ML scoring → consumers |
| `outliers_rejected.v1` | source_event_id | transform → diagnostics |

Topics are created by the team in the Condense portal (the team ACL allows read/write/describe/delete but not create).
User-role topics: 2 partitions, replication 1, 30-minute retention — history lives in the app database.
Verified end to end on 28 Nov 2026: 607 events produced, 307 processed, 261 outputs consumed, 0 errors.

## Connector budget (hard cap: 10 per workspace, rules §7/§16)

| # | Connector | Kind | Reads → Writes | Status |
|---|---|---|---|---|
| 1 | probe-telematics | Prebuilt Data Simulator (Telematics) | → raw.vehicle.v1 | deployed |
| 2 | fleetpulse-processor | Custom transform (stages A–F) | raw.vehicle/ops/infra/context → state, alerts, rejected, workflow | deployed |
| 3 | pulse-city | Custom transform (city packs) | raw.vehicle, raw.context → alerts, workflow, state | deployed |
| 4 | fleetpulse-quality | Custom transform (data quality, schema drift) | rejected, state → state, alerts | code ready, see guide |
| 5 | fleetpulse-notary | Custom transform (Merkle-sealed checkpoints) | alerts, workflow → state | code ready, see guide |
| 6 | fleet-sim-2 | Prebuilt Data Simulator (second profile) | → raw.vehicle.v1 | planned, see guide |
| 7 | urgent-filter | Prebuilt Filter/Alert utility (optional) | alerts → alerts.urgent.v1 (10th topic) | optional |

Each custom transform ships a `topology.json` with its exact topics and accepts `INPUT_TOPICS`, so the topics can be
declared on the Condense node and the canvas draws the edges. Step by step: [CONDENSE-PIPELINE-GUIDE.md](CONDENSE-PIPELINE-GUIDE.md).
Decision record: [ADR 012](decisions/012-downstream-condense-transforms.md). Never exceed 10.


## v2: what Condense decides and who consumes it

**New event types, no new topics** (team budget: 9 of 10 topics, 1 kept spare):

| Event type | Topic | Producer | Purpose |
|---|---|---|---|
| `pipeline.metrics` | state.v1 (key `pipeline`) | transform, every 5 s | per-stage counts, p50/p95, rejects by reason, runtime → status pill, X-Ray, hub core |
| `partner.request` | workflow.v1 | transform stage F | who must hear about a trip state (party = cpo, dealer, insurer, shipper, chat, city, eway) |
| `partner.<party>.<verb>` | raw.ops.v1 | sandbox clones | replies that stage E applies (slot confirmed/rejected, van booked, road closed, safe-drop, …) |
| `quality.scorecard` | state.v1 (key `quality`) | fleetpulse-quality, every 10 s | per-source reject counts, reasons, health, overall reject rate |
| `quality.drift` | alerts.v1 | fleetpulse-quality | first failure, new error code or new payload shape per source |
| `ledger.checkpoint` | state.v1 (key `ledger`) | fleetpulse-notary, every 20 records or 15 s | Merkle root over alert + workflow records, chained to the previous checkpoint |

**Consumer groups** (all prefixed `outliers_`):

| Group | Reads | Notes |
|---|---|---|
| `processor-v1` | raw.* | the transform; must have ≥1 member for "Condense · live" |
| `app-state-v1` | state, alerts, rejected, workflow (partner.request only) | backend projector, direct-assigned at the live end |
| `clone-voltgrid-v1` … `clone-eway-v1` (7) | workflow.v1 | one per partner clone, each keeps only its party |

**Status honesty.** The header pill reads `Condense · live` only when transform output arrived ≤ 10 s ago *and* the transform
reports `runtime=condense`; otherwise `Kafka · live`, `degraded` or `Local failover`, each with its measured reason
(see [features/pipeline-status.md](features/pipeline-status.md)).

**Second transform: `pulse-city`** (consumer group `pulse-city-v1`, raw.vehicle + raw.context in). It emits
`flood.risk` / `security.alert` / `welfare.*` to alerts.v1, `partner.request` (city, insurer) to workflow.v1 and its
own `pipeline.metrics`. Live tide (`tide.observation`, Open-Meteo Marine) enters on raw.context.v1. See
[features/pulse-city.md](features/pulse-city.md).

**Prebuilt Condense connector: `probe-telematics`** (Library → Data Simulator → Telematics, 1 record / 2 s). Publishes
third-party telematics (`vehicleId`, `location`, `speed`, `rpm`, `engineTemp`, …) to `raw.vehicle.v1`. Stage B of
`fleetpulse-processor` adapts the schema into our envelope (`vehicle.gps`, `PROBE-<id>`, source
`condense-data-simulator:telematics`) and applies the Mumbai service-area geofence: in-area probes join crowd sensing;
out-of-area probes go to `rejected.v1` as `OUT_OF_REGION` (visible in X-Ray's reject counts). Connectors in the workspace: 3 of 10.
