# FleetPulse: write-up (Configure 2026, team Outliers)

*Rulebook §10 item 08: problem, solution, how we used Condense, tech stack, challenges, limitations and next steps.*

![FleetPulse architecture](images/architecture.png)

## Problem

Urban delivery fleets in Mumbai lose promises they could have kept. Vehicle health, GPS, traffic, flooding, loading
bays, EV energy, chargers and driver safety are watched in separate tools, so a dispatcher sees a late delivery only
after it is late. Failed first attempts, "ghost" chargers, monsoon waterlogging and crashes make it worse, and every
party around the trip (driver, customer, insurer, charge-point operator, dealer, shipper, city) learns late and
separately.

**Target user:** the dispatcher or fleet operations lead of an urban last-mile fleet.

## Solution

One Condense stream turns every signal into **one explainable risk per delivery** and **ranked recovery options that
pass hard constraints**, lets a human approve, fans the decision out to everyone who needs it, and measures the outcome.

- **Explainable risk:** `R = 100 × (0.35 D + 0.20 H + 0.15 E + 0.10 C + 0.10 L + 0.10 S)`, in points per cause, with
  provisional states and hysteresis.
- **Constraint-checked recovery:** handoff, reroute, alternate bay, charging stop or wait, each checked for energy
  reserve, vehicle health, availability, bay fit and feed freshness, and ranked with its knock-on cost.
- **Closed loop:** an approval is a `raw.ops.v1` event that Condense re-decides; stale approvals are refused.
- **Ecosystem:** the transform decides which party must hear about each change (`partner.request` on `workflow.v1`);
  seven sandbox companies reply through the stream, and `partner-gateway` delivers to real HTTPS webhooks.
- **Impact Scorecard:** every approved decision is compared with "continue and wait" and written to a hash-chained
  ledger (late minutes, ₹ penalties, kg CO₂, failed first attempts avoided).

## How we used Condense

The whole pipeline runs in the Condense workspace **Outliers**: **8 of 10 connectors, all running, 0 errors**
(verified 29 Nov 2026 in the console and on Kafka: every consumer group STABLE with a Condense member, every custom
connector reporting `runtime: condense`).

| Node | Kind | Role |
|---|---|---|
| `probe-telematics`, `fleet-sim-2` | prebuilt Data Simulators | Telematics traffic into `raw.vehicle.v1` (stage B adapts and geofences it) |
| `open-meteo-feed` | custom input connector | live rain, air quality and tide into `raw.context.v1` |
| `fleetpulse-processor-v2` | custom transform | stages A to F: ingest, validate, enrich, window and correlate, risk + constraints + recovery, route and fan out |
| `pulse-city-v2` | custom transform | flood risk from tide + rain + crawling vans, Cargo Shield, heat and duty welfare, Golden-Hour crash response |
| `fleetpulse-quality` | custom transform | dead-letter scorecards and schema-drift alerts |
| `fleetpulse-notary` | custom transform | SHA-256 leaves sealed into chained Merkle checkpoints |
| `partner-gateway` | custom output connector | partner requests to HTTPS webhooks with idempotency keys and retries |

**Kafka:** 9 of 10 topics (`raw.vehicle|ops|infra|context`, `state`, `alerts`, `workflow`, `rejected`, `ml`, prefix
`outliers_`). New capabilities add event types, never topics. Clients use bounded reconnect backoff, idempotent lz4
producers and change suppression (0.33 state outputs per input; lag 0 at 250m CPU).

## Tech stack

- **Stream:** Condense custom applications in Python 3.12 with `confluent-kafka` (vendored wheel), Condense Data
  Simulators, Condense-managed Kafka (SASL/SCRAM).
- **Backend:** FastAPI, SQLAlchemy (SQLite or PostgreSQL), WebSocket fan-out, scikit-learn (HistGradientBoosting ETA,
  MLP late classifier, IsolationForest), fastembed (bge-small) hybrid RAG, optional Claude copilot.
- **Frontend:** React 19, Vite, MapLibre GL, deck.gl, three.js, a custom glass-cockpit design system.
- **Data:** seeded synthetic generator anchored to Mumbai; OSRM routing; OpenStreetMap; Open-Meteo.

## Challenges

- **No PyPI on Condense build servers:** each connector vendors the official `confluent_kafka` wheel and installs with
  `--no-index`.
- **Variables carry from the draft:** a published version inherits only the variables declared in its draft; a missing
  list produced containers with no Kafka settings and empty logs. Documented as a hard rule in the runbook.
- **Caps:** 10 topics, 10 connectors, 5 drafts. We designed around event types instead of topics, reuse one draft for
  many apps, and enforce the connector budget in CI (`make condense-check`).
- **Canvas edges:** Condense draws edges only from prebuilt connectors' direction-marked topic fields; custom apps cannot
  declare direction, so our `/flow` page draws the full topology from each connector's `topology.json`.
- **Honest failover:** the same transform code runs in Condense, as a Kafka runner, or in-process, and the UI says which.

## Reproduce

`make demo` installs, runs the 89 tests and the build, then starts the API (:8000) and apps (:5173) in `FP_MODE=local`
(no Kafka needed). `make smoke` checks the live API end to end. With Kafka values in `.env` and `FP_MODE=kafka`, the app
consumes the decisions computed in Condense. See the [README](../README.md#11-reproduce-the-demo).

## Limitations (honest)

All fleet data is synthetic (Mumbai-anchored, real roads via OSRM, live weather and air quality). Money and CO₂ factors
are illustrative and model metrics describe the simulator. The crash response models coordination only; real
emergencies go to 108/112. War Room agents are transparent rules with an optional LLM copilot, and a human approves every
consequential action. The web apps run locally rather than at a hosted URL. The notary chain is not anchored outside
Condense.

## Next steps

Real telematics and dashcam adapters through Condense connectors (CAN, OBD-II, MQTT); the urgent-alert filter on the
reserved topic; driver Drive Mode; external anchoring of notary roots; multi-city rollout.
