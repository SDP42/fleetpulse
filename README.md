# FleetPulse

**Real-time fleet disruption intelligence for urban delivery dispatchers — built for Condense.**

> Configure 2026 (Condense × Bosch MPS) · Fleet management · Vehicle health · EV charging · Loading zones · Driver safety

Urban delivery dispatchers see GPS, vehicle health, road congestion, loading-bay occupancy and EV charge as
separate alerts. FleetPulse correlates these streams into **one explainable delivery-risk score per trip**,
proposes **feasible, constraint-checked recovery actions** for a human to approve, and turns the same stream
into **ready-made evidence for every company around the delivery** (shipper, insurer, OEM, charge-point
operator, tax authority, end customer).

New here? Read the **[complete explainer](docs/EXPLAINER.md)** first.

## Judges: start here (5 minutes)

1. **Run it** (Python 3.12, Node 20+). Kafka credentials go in a private `.env` (see [Configuration](#configuration-environment-variables-never-committed)); without them it runs fully offline in `FP_MODE=local`.
   ```bash
   python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt && npm --prefix landing install
   .venv/bin/uvicorn backend.app.main:app --port 8000      # terminal 1
   npm --prefix landing run dev                            # terminal 2
   ```
2. **Open three screens:**
   - `http://localhost:5173/hub`: the live Condense core and every app. The pill top-right says whether decisions come from Condense right now.
   - `http://localhost:5173/theatre`: press **Trigger: EV-07 overheats on SEG-12** and watch six partner apps receive their records with measured latency.
   - `http://localhost:5173/xray`: every record through stages A–F, real topic offsets and the lag of all ten consumer groups.
3. **Check that Condense is doing the work:** in the Condense workspace **Outliers** → Pipelines you will find `fleetpulse-processor`
   (stages A–F) and `pulse-city` (city packs) running as custom transforms, fed by the prebuilt **Data Simulator** connector
   (`probe-telematics`, third-party telematics normalised and geofenced in stage B). Each transform publishes its own `pipeline.metrics` with `runtime: condense`; X-Ray shows them.
   For read access to the workspace, ask the team on Discord (we add you; no passwords are shared in this repo).
4. **Follow one delivery:** open `/ops?trip=TR-09` (DL-17 on EV-07, promised 10:40). The risk is broken into points per cause,
   the options pass hard constraints, and **Approve** goes back through Condense as an event.

Measured numbers, what is simulated, and limits: see [Limitations](#limitations-honest) and [docs/features/pipeline-status.md](docs/features/pipeline-status.md).


## v2: one stream, a whole city

The same Condense pipeline now also drives a **sandbox city**. The transform decides which party around a delivery must
hear about each change and fans it out on `workflow.v1`. Seven fictional partner companies (charge-point operator,
dealer, insurer, shipper, customer chat, ward control room, e-way bill desk) each consume it through their own Kafka
consumer group. Their replies go back through Condense and change the decision. Everything is measured and labelled:
the header says whether the decision really came from Condense right now.

| Experience | Route | What you see |
|---|---|---|
| City at a glance | `/hub` | three.js Condense core (stage rings lit by the transform's own metrics, one particle per real record) + live app tiles |
| Pipeline X-Ray | `/xray` | every record through stages A–F, real topic offsets, consumer-group lag, raw-vs-derived inspector |
| Dispatch on the City Twin | `/ops` | deck.gl trails, risk hexes, charger/bay columns, 3D OSM buildings lit by the computed sun, flight to the selected delivery |
| Ecosystem Theatre | `/theatre` | one click → partners react in 0.1–2.3 s with measured latency chips and beams |
| Sandbox clones | `/c/voltgrid` `/c/servicebay` `/c/shieldsure` `/c/quickkart` `/c/pulsechat` `/c/wardroom` `/c/eway` | each its own product, consumer group and reply buttons |
| Recording mode | any route `?demo=1` | 8-beat guided tour with captions; ⌘K palette everywhere |

### Coverage of the rulebook domains (§03)

| Domain | Where FleetPulse covers it |
|---|---|
| Fleet tracking | live positions, trails, City Twin, driver app, customer tracking (privacy circle) |
| Vehicle health | CAN health → `H` factor, anomaly model, ServiceBay job cards before a breakdown |
| Geofencing & alerts | crowd-sensed flood cells, Ward War-Room closures, bay geofences, alert hysteresis |
| EV charging | arrival-SoC reserve, charging options, VoltGrid slot reservations (`CPO_SLOT`), smart charging plan |
| Driver behaviour & safety | harsh-event patterns → `S` factor, context-fair scores, ShieldSure FNOL drafts |
| Logistics / last-mile | one risk per delivery, ranked feasible recoveries, QuickKart SLA, PulseChat safe-drop, e-way bill Part-B |
| Traffic & congestion | multi-vehicle congestion (≥3 probes), live OSRM alternatives, road closures that re-plan trips |
| Connected-vehicle insights | X-Ray, pipeline metrics, insights BI, ML second opinion, audit ledger |

### Kafka and Condense budget (team prefix `outliers_`)

| Topics: 9 of 10 (one kept spare) | Producer → consumer |
|---|---|
| `raw.vehicle.v1` `raw.ops.v1` `raw.infra.v1` `raw.context.v1` | generator, apps, clones, Open-Meteo → transform |
| `state.v1` (incl. `pipeline.metrics`) `alerts.v1` `rejected.v1` | transform → app |
| `workflow.v1` (incl. `partner.request`) | transform + automation → app and 7 clone groups |
| `ml.v1` | ML scoring → consumers |

| Connectors (cap 10; **3 deployed**) | Kind | Status |
|---|---|---|
| fleetpulse-processor | custom transform (stages A–F) | code ready; deployment in the workspace pending (see below) |
| pulse-city | custom transform (tide+rain flood risk, Cargo Shield, heat, duty) | **v1.0.0 deployed and live in Condense** (group `outliers_pulse-city-v1`, runtime `condense`) |
| probe-telematics | **prebuilt Condense Data Simulator** (Telematics, 1 record / 2 s) → `raw.vehicle.v1` | **deployed and live**; stage B adapts its schema, geofences to Mumbai, dead-letters the rest as `OUT_OF_REGION` |

New features use **new event types inside existing topics**: no new topics, by design.

### Run against Condense (`FP_MODE=kafka`)
1. Put the organiser credentials in `.env` (git-ignored): `FP_MODE=kafka`, `FP_KAFKA_BOOTSTRAP`, `FP_KAFKA_USERNAME`,
   `FP_KAFKA_PASSWORD`, `FP_KAFKA_PREFIX=outliers_`.
2. Deploy `condense/fleetpulse-processor` as a custom transform with `FP_RUNTIME=condense` (steps in its README).
3. Start the API and the apps as below. The header pill turns violet **Condense · live** once the transform's
   output arrives. If no transform is consuming, it says so and the same processor code runs in-process (rules §07 resilience).

### Reproduce the demo
Open `http://localhost:5173/hub?demo=1`. Use **→** for the next beat, and press **T** on the Theatre to trigger the cascade.

### Built vs planned (so nothing is a surprise)

| Status | Items |
|---|---|
| **Built and running** | stream transform A–F, First-Attempt Guard, Domino View (knock-on cost per option), pulse-city transform, explainable risk + constraint-checked recovery, action loop, 7 partner clones with replies through Condense, Charger Truth Layer, tide+rain flood risk, Cargo Shield, heat & duty advisories, Theatre, X-Ray, City Twin, persona apps, driver PWA, customer tracking, copilot, audit ledger, ML second opinion |
| **Planned, not built** | Charge Exchange (`/exchange`), Agent War Room (`/warroom`), Golden-Hour crash response + Lifeline clone, emergency green corridor, dashcam vision + Drive Mode, Battery Passport, Tyre & Load Guard, cold chain. These appear only in planning notes (`docs/next/`, `left.md`). |

### Limitations (honest)
- All data is synthetic. Partners are fictional sandbox clones, and nothing is filed, charged or claimed anywhere.
- OSM building heights in Mumbai are patchy, and the sun is computed rather than observed.
- At the time of writing the transform is not yet consuming in the Condense workspace (consumer group without members),
  so screens run on the labelled local failover.


## What works today

| Area | Feature |
|---|---|
| Stream engine | Stages A–F (ingest → validate → enrich → window/correlate → risk/constraints → route) in `condense/fleetpulse-processor`, deterministic and tested against the solution concept's canonical numbers |
| Risk | `R = 100 × (0.35D + 0.20H + 0.15E + 0.10C + 0.10L + 0.10S)`, non-EV renormalization, provisional state for missing inputs, alert hysteresis (open after 30 s, resolve after 60 s, critical flags bypass) |
| Decisions | Ranked options (handoff, alternate route, alternate bay, charging stops, wait) with hard constraints: energy reserve, vehicle health, availability, bay fit, feed freshness |
| Action loop | Dispatcher accepts → `action.review` event → pipeline recomputes → state + audit; stale versions → 409, infeasible → 422, idempotent `request_id` |
| Live UI | 3D landing page (`landing/`) → control room (`frontend/`) with live dock: run clock, counters, risk board, reason codes, six-factor bars, raw-topic feed, decisions |
| Counterfactual replay | Re-runs the seeded scenario under each decision and decision time ("deciding at 10:01 still leaves +11 min; at 10:02 on time") |
| SLA evidence pack | Delay minutes attributed to road / consignee site / carrier with cited event IDs and a sha256 seal |
| Partner packets | Insurer FNOL, OEM warranty pre-assessment + dealer slot, GLEC carbon ledger, e-way bill Part-B draft, multilingual customer ETA (EN/HI/MR), OCPI-style charger slot request |
| Explainability & trust | "Why it changed" with per-component risk points · hash-chained audit ledger with `/api/ledger/verify` · pipeline SLO and data-quality scorecard · generated shift handover report |
| Connected apps | Customer tracking page (signed link, honest ETA window, reschedule → pipeline) · installable driver PWA (handoffs, hazards, one-tap field reports) |
| Scenario Lab | Inject road closures, floods, bay blocks, charger outages, overheating, rain — by button or plain English |
| Integrations | Live Open-Meteo weather, OSRM routing, OpenStreetMap chargers; partner clones (OCPI, e-way bill, FNOL, dealer, messaging, yard, city) called over HTTP; GeoJSON / ICS / Prometheus exports |
| AI | Ops Copilot (Claude tool-runner agent: agentic RAG over the playbook, read-only SQL, what-if, evidence, health) with an offline planner fallback; IsolationForest health-anomaly model |

## Run it locally

Requirements: Python 3.12, Node 20+.

```bash
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt
```

```bash
.venv/bin/uvicorn backend.app.main:app --port 8000
```

```bash
npm --prefix landing install && npm --prefix landing run dev
```

Open http://localhost:5173 (landing) → **Launch FleetPulse** → control room at `/app/`. Driver app: `/app/driver/`. Customer tracking links: Automation → Apps.
Full documentation: [docs/README.md](docs/README.md). In the control room,
press **Shift+L** or click **LIVE** for the live dock, and **Ask FleetPulse** for the copilot.

Tests: `.venv/bin/pytest -q tests`

### Configuration (environment variables, never committed)

| Variable | Default | Purpose |
|---|---|---|
| `FP_MODE` | `local` | `local` runs the processor in-process; `kafka` will consume Condense output topics |
| `FP_SIM_SPEED` | `4` | Scenario seconds per wall-clock second |
| `FP_DATABASE_URL` | SQLite file | SQLAlchemy URL (PostgreSQL supported) |
| `ANTHROPIC_API_KEY` | — | Enables the Claude copilot; without it the offline planner answers |
| `FP_KAFKA_BOOTSTRAP`, `FP_KAFKA_PREFIX`, `FP_KAFKA_USERNAME`, `FP_KAFKA_PASSWORD` | — | Condense-managed Kafka (team prefix + credentials from organizers) |

## Repository layout

| Path | What |
|---|---|
| `condense/fleetpulse-processor/` | Stream processor (Condense custom transform) |
| `generator/` | Seeded synthetic scenario generator (S1 disruption, baseline, malformed samples) |
| `backend/` | FastAPI API, projector, WebSocket hub, features, AI |
| `frontend/` | Control room UI (see disclosure) + `live/` layer |
| `landing/` | 3D landing page + all persona apps, experiences (`src/apps/`) and sandbox clones (`src/clones/`) |
| `docs/next/` | v2 plan, UI/UX spec and research |
| `docs/` | Architecture, event contracts, ecosystem research, playbook |

## Status of the Condense deployment

The processor is written to run as a Condense custom transform on the team-prefixed topics in
[docs/architecture.md](docs/architecture.md). Workspace deployment is pending organizer credentials; until then
the same code runs in-process (`FP_MODE=local`). Nothing in this repository fakes a Condense connection.

## Disclosures (rules §8, §10)

- **Frontend reuse:** the static control-room UI in `frontend/` (excluding `frontend/live/`) was prepared before
  the build window as a design prototype — see [frontend/REUSE.md](frontend/REUSE.md).
- **Built during the window (28–29 Nov 2026):** processor, generator, backend, live layer, landing page, AI, tests, docs.
- **AI tools:** Claude Code (Anthropic) assisted with code and docs in this repository; output was reviewed and
  verified with the test suite and live runs. The pre-window frontend was produced with OpenAI Codex.
- **Data:** all vehicles, trips, roads, bays, chargers and messages are synthetic. Plates are format-only placeholders.
  Partner APIs (e-way bill, OCPI, insurer, dealer) are mocked; emission factors are illustrative.
- **Third-party:** open-source libraries per `backend/requirements.txt` and `landing/package.json`; Tata Ace preview
  image CC BY 4.0 (ppetrickshiv / Sketchfab); map tiles © OpenStreetMap contributors.

## License

MIT — see [LICENSE](LICENSE).
