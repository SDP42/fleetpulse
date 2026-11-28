# FleetPulse architecture

```
 ┌────────────────────┐    ┌──────────────────────────┐    ┌────────────────────────────────────┐
 │ generator/ (seeded │    │  Condense-managed Kafka  │    │  Condense workspace                │
 │ synthetic fleet)   ├───►│  P.raw.vehicle.v1        ├───►│  fleetpulse-processor (custom app) │
 │ GPS · CAN health · │    │  P.raw.ops.v1            │    │  A ingest  → B validate/normalize  │
 │ EV · plans · bays  │    │  P.raw.infra.v1          │    │  C enrich  → D window/correlate    │
 │ chargers · roads   │    └──────────────────────────┘    │  E risk/ETA/constraints → F route  │
 └────────────────────┘                                    └───────────────┬────────────────────┘
          ▲                                                                │
          │ dispatcher actions (outbox → P.raw.ops.v1)                     ▼
 ┌────────┴──────────────────────────────────────┐        ┌──────────────────────────┐
 │ backend/ FastAPI                              │◄───────┤ P.state.v1  P.alerts.v1  │
 │ consumer → SQL projections (event_log, trip,  │        │ P.rejected.v1            │
 │ cases, audit) → REST + WebSocket /changes     │        └──────────────────────────┘
 │ AI: anomaly ML, ETA model, RAG copilot, agent │
 └────────┬──────────────────────────────────────┘
          ▼
   frontend/ dispatcher UI (map, trip, disruption desk, energy, safety)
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

| # | Connector | Kind |
|---|---|---|
| 1 | fleetpulse-processor | Custom transform (all logical stages A–F) |
| 2 | Alerts utility on `P.state.v1` (urgent band) | Prebuilt utility (optional) |
| 3 | Split utility (rejected vs valid) | Prebuilt utility (optional) |

Input arrives through Kafka topics directly (generator is an external producer), so no input
connector is strictly required. Planned total ≤ 4; never exceed 10.
