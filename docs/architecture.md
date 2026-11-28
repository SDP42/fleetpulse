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

## Kafka topic budget

Rules §7: every resource must start with the team prefix `P`; usage limits are published by the
organizers. We keep the physical layout **at 6 topics** (well under a 10-topic quota):

| Topic | Key | Producer → Consumer |
|---|---|---|
| `P.raw.vehicle.v1` | vehicle_id | generator → Condense (GPS, health, EV, driving events) |
| `P.raw.ops.v1` | vehicle_id | generator + backend outbox → Condense (delivery plans, dispatcher actions) |
| `P.raw.infra.v1` | entity_id | generator → Condense (road segments, bays, chargers) |
| `P.state.v1` | vehicle_id | Condense → backend (trip state, features, recommendations; `event_type` distinguishes) |
| `P.alerts.v1` | vehicle_id | Condense → backend (risk band transitions with evidence) |
| `P.rejected.v1` | source_event_id | Condense → backend (sanitized dead letters) |

Consumer groups: `P.app-state-v1`, `P.processor-v1`.

## Connector budget (hard cap: 10 per workspace, rules §7/§16)

| # | Connector | Kind |
|---|---|---|
| 1 | fleetpulse-processor | Custom transform (all logical stages A–F) |
| 2 | Alerts utility on `P.state.v1` (urgent band) | Prebuilt utility (optional) |
| 3 | Split utility (rejected vs valid) | Prebuilt utility (optional) |

Input arrives through Kafka topics directly (generator is an external producer), so no input
connector is strictly required. Planned total ≤ 4; never exceed 10.
