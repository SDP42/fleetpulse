<div align="center">

# FleetPulse

### Real-time fleet disruption intelligence for urban delivery, decided inside a Condense stream

**One explainable risk per delivery · constraint-checked recovery a human approves · evidence for every company around the trip**

[![CI](https://github.com/SDP42/fleetpulse/actions/workflows/ci.yml/badge.svg)](https://github.com/SDP42/fleetpulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4fd18b.svg)](LICENSE)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776AB?logo=python&logoColor=white)
![Node 20+](https://img.shields.io/badge/node-20%2B-339933?logo=node.js&logoColor=white)
![React 19](https://img.shields.io/badge/react-19-61DAFB?logo=react&logoColor=black)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)
![Apache Kafka](https://img.shields.io/badge/Apache%20Kafka-Condense-231F20?logo=apachekafka&logoColor=white)
![Tests](https://img.shields.io/badge/tests-84%20passing-4fd18b)

*Configure 2026 · Condense × Bosch MPS · fleet management · vehicle health · EV charging · loading zones · driver safety*

<img src="docs/images/landing.webp" alt="FleetPulse landing page: the live highest-risk delivery over a physically lit 3D city" width="100%" />

</div>

---

## Contents

- [Why FleetPulse](#why-fleetpulse)
- [Judges: start here (5 minutes)](#judges-start-here-5-minutes)
- [The product, screen by screen](#the-product-screen-by-screen)
- [Architecture](#architecture)
- [How Condense and Kafka are used](#how-condense-and-kafka-are-used)
- [The decision loop](#the-decision-loop)
- [Features](#features)
- [Trust: data quality and tamper evidence in the stream](#trust-data-quality-and-tamper-evidence-in-the-stream)
- [Run it](#run-it)
- [Configuration](#configuration)
- [Repository layout](#repository-layout)
- [Quality: tests and measured results](#quality-tests-and-measured-results)
- [Design system](#design-system)
- [Built vs planned](#built-vs-planned)
- [Documentation](#documentation)
- [Disclosures](#disclosures)
- [Contributing, security, license](#contributing-security-license)

## Why FleetPulse

An urban delivery dispatcher in Mumbai watches GPS, CAN health, road congestion, loading-bay occupancy and EV battery as
**separate alerts**. None of them says which delivery will actually miss its promise, or what is still feasible.

FleetPulse fuses those streams **inside a Condense pipeline** into:

1. **One explainable risk per delivery.** `R = 100 × (0.35 D + 0.20 H + 0.15 E + 0.10 C + 0.10 L + 0.10 S)`, broken into
   points per cause, provisional when inputs are missing, with alert hysteresis so nothing flaps.
2. **Ranked recovery a human approves.** Handoff, alternate route, alternate bay, charging stop or wait, each checked
   against hard constraints (energy reserve, vehicle health, availability, bay fit, feed freshness) and against its
   knock-on cost for other deliveries. **Approve** goes back through Condense as an event.
3. **Evidence for everyone around the trip.** The transform decides which party must hear about each change and fans it
   out: charge-point operator, dealer, insurer, shipper, customer chat, ward control room, e-way bill desk. Their replies
   flow back through the stream and change the decision.

> All data is synthetic and every partner is a fictional sandbox company. Nothing is filed, charged or claimed anywhere.

## Judges: start here (5 minutes)

1. **Run it** ([details](#run-it)). Without Kafka credentials it runs fully offline in `FP_MODE=local`, with the same
   transform code in-process. One command sets up, starts both servers and smoke-tests the APIs:
   ```bash
   make setup && make demo        # then, in another terminal: make smoke
   ```
   Or by hand:
   ```bash
   python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt && npm --prefix landing install
   .venv/bin/uvicorn backend.app.main:app --port 8000     # terminal 1
   npm --prefix landing run dev                           # terminal 2
   ```
2. **Open four screens**
   - `http://localhost:5173/hub`: the machined Condense instrument and every app. The annunciator top-right says whether
     decisions come from Condense right now.
   - `http://localhost:5173/flow`: the whole stream system as one live graph: sources, topics, four transforms and every
     consumer group, with where each transform runs. Press **Follow a record** to walk one event's path hop by hop.
   - `http://localhost:5173/theatre`: press **Trigger: EV-07 overheats on SEG-12** and watch six partner apps receive
     their records with measured latency.
   - `http://localhost:5173/notary`: verify a Merkle checkpoint sealed in the stream, then run the **tamper drill**.
3. **Follow one delivery:** `/ops?trip=TR-09` (DL-17 on EV-07, promised 10:40). Risk in points per cause, options that
   pass hard constraints, **Approve** through Condense.
4. **See the outcome, not just the alert:** `/insights` and `/command` show the **Impact Scorecard** (late minutes,
   rupees and CO₂ avoided per approved decision, against doing nothing); `/warroom` lets five role agents argue one
   delivery; `/exchange` shows EVs bidding for charger ports by need; Scenario Lab → **Crash** runs the Golden-Hour
   response on `/city`.
5. **Ask it anything:** press **Ask** on any app and type in your own words ("which gaadi will blow its deadline?").
6. **Check Condense:** workspace **Outliers** → Pipelines shows `fleetpulse-processor` (stages A to F) and `pulse-city`
   running as custom transforms, fed by the prebuilt **Data Simulator** `probe-telematics`. Each transform publishes its
   own `pipeline.metrics` with `runtime: condense`. Ask the team on Discord for read access (no passwords in this repo).

## The product, screen by screen

| | |
|---|---|
| <img src="docs/images/hub.webp" alt="City at a glance: the machined 3D Condense instrument and live app instruments" /> **City at a glance `/hub`**: PBR model of the transform; status lamps follow its own metrics, every live record travels the conduit. | <img src="docs/images/ops.webp" alt="Dispatch: deliveries ranked by risk on a live map with the selected route in magenta" /> **Dispatch `/ops`**: deliveries ranked by risk on the City Twin, why it changed, ranked feasible options, Approve. |
| <img src="docs/images/flow.webp" alt="Pipeline canvas: sources, topics, Condense transforms and consumer groups as a live graph" /> **Pipeline canvas `/flow`**: the full topology with records moving at their measured rate, runtime per transform, guided record traces, throughput history, PNG export. | <img src="docs/images/notary.webp" alt="Notary chain: Merkle checkpoints and a live Merkle tree with verification" /> **Notary `/notary`**: Merkle-sealed checkpoints from a Condense transform, verified twice; tamper drill. |
| <img src="docs/images/insights.webp" alt="Insights: Sankey of hub to cause to outcome, risk scatter, factor heatmap" /> **Insights `/insights`**: hub → cause → outcome Sankey, risk landscape, factor heatmap, automation, model quality. | <img src="docs/images/yard.webp" alt="Yard: dock plan schematic, bay instruments, Gantt timeline and hourly heat strip" /> **Yard `/yard`**: dock plan, bay instruments, Gantt of holds and inbound ETAs, hourly heat strip. |
| <img src="docs/images/fleet.webp" alt="Fleet health table with a realistic 3D vehicle twin" /> **Fleet `/fleet`**: health per van, time to critical, anomaly score, a modelled 3D twin with x-ray components. | <img src="docs/images/theatre.webp" alt="Ecosystem Theatre: partner apps reacting to one incident" /> **Theatre `/theatre`**: one incident, seven companies reacting through their own consumer groups. |
| <img src="docs/images/quality.webp" alt="Data quality: health gauge and history, sources by error code, inject test, drift alerts" /> **Data quality `/quality`**: every source scored by error code, health history with drift markers, the exact data contract, and a one-click test that proves malformed records are caught. | <img src="docs/images/xray.webp" alt="Pipeline X-Ray: a funnel through stages A to F with live records, record tape and stage latency" /> **X-Ray `/xray`**: inside the processor: a funnel through stages A to F sized by records passed on, suppression and dead-letter, a live record tape, stage latency, raw-vs-derived inspector. |

Field apps run in a daylight theme: the **driver PWA** (`/driver`, next stop, navigation hand-off, voice reports) and
**customer tracking** (`/track`, honest arrival window, reschedule, privacy circle). Seven sandbox partner apps live at
`/c/voltgrid`, `/c/servicebay`, `/c/shieldsure`, `/c/quickkart`, `/c/pulsechat`, `/c/wardroom` and `/c/eway`.

## Architecture

```mermaid
flowchart LR
  subgraph SRC[Sources]
    GEN[Synthetic fleet<br/>seeded generator, 41 vans]
    SIM[probe-telematics<br/>Condense Data Simulator]
    APP[Driver + customer apps]
    MET[Open-Meteo live<br/>rain, tide, air]
    CLN[7 partner sandboxes<br/>replies]
  end
  subgraph IN[Kafka input topics]
    RV[raw.vehicle.v1]
    RO[raw.ops.v1]
    RI[raw.infra.v1]
    RC[raw.context.v1]
  end
  subgraph CD[Condense custom transforms]
    FP[fleetpulse-processor<br/>A ingest · B validate · C enrich<br/>D window · E risk + constraints · F route]
    PC[pulse-city<br/>flood risk · Cargo Shield · heat · duty]
    QU[fleetpulse-quality<br/>scorecards · schema drift]
    NO[fleetpulse-notary<br/>Merkle-sealed checkpoints]
  end
  subgraph OUT[Kafka output topics]
    ST[state.v1]
    AL[alerts.v1]
    RJ[rejected.v1]
    WF[workflow.v1]
    ML[ml.v1]
  end
  subgraph USE[Consumers]
    API[FastAPI projector<br/>WebSocket · REST]
    UI[Control room + field apps]
    PG[7 partner consumer groups]
  end
  GEN --> RV & RO & RI
  SIM --> RV
  APP --> RO
  MET --> RC
  CLN --> RO
  RV & RO & RI & RC --> FP
  RV & RC --> PC
  FP --> ST & AL & RJ & WF
  PC --> AL & WF & ST
  RJ --> QU
  ST -. metrics .-> QU
  QU --> ST & AL
  AL & WF --> NO
  NO --> ST
  ST & AL & RJ & WF --> API
  API --> ML
  API --> UI
  WF --> PG
  PG -. replies .-> CLN
```

**Principles:** the decision is computed in the stream, not in the app; every output carries lineage back to its input
events; decisions return as events (closed loop); duplicates are suppressed by event ID; the same transform code runs
in Condense, as a local Kafka runner, or in-process, and the UI always says which. More: [docs/architecture.md](docs/architecture.md).

## How Condense and Kafka are used

**Topics: 9 of 10** (team prefix `outliers_`, one kept spare). New features add event types, never topics.

| Topic | Producer → consumer | Carries |
|---|---|---|
| `raw.vehicle.v1` `raw.ops.v1` `raw.infra.v1` `raw.context.v1` | generator, Data Simulator, apps, partners, Open-Meteo → transforms | GPS, CAN health, EV, plans, bays, chargers, roads, weather, actions, partner replies |
| `state.v1` | transforms → app, quality | trip state, `pipeline.metrics`, `charger.truth`, `quality.scorecard`, `ledger.checkpoint` |
| `alerts.v1` | transforms → app, automation, notary | alert lifecycle, city hazards, `emergency.incident` / `emergency.yield`, `quality.drift` |
| `workflow.v1` | transform stage F + automation → app, 7 partner groups, notary | `partner.request`, `exchange.fill`, `agent.turn`, approvals, automation decisions |
| `rejected.v1` | stage B → quality | sanitised dead letters (never the payload body) |
| `ml.v1` | ML scoring → consumers | ETA correction, P(late) |

**Connectors (cap 10, rulebook §07).** The single source of truth is [`condense/connectors.json`](condense/connectors.json);
`make condense-check` fails if the plan goes over 10 connectors, uses a topic outside the 9 we created, or a custom
connector is missing its vendored Kafka wheel. `GET /api/pipeline/connectors` and the **Connectors** KPI on `/flow`
show the live count (a connector counts as deployed once its `pipeline.metrics` heartbeat says `runtime: condense`).

| # | Connector | Kind | Status (verified 29 Nov, 18:45 IST) |
|---|---|---|---|
| 1 | `probe-telematics` | prebuilt Data Simulator (Telematics, 2000 ms) → `raw.vehicle.v1`; stage B adapts and geofences it | running |
| 2 | `fleetpulse-processor-v2` | custom transform, stages A to F (incl. Dashcam Vision, Charge Exchange) | running 1.0.6, group `outliers_processor-v1` |
| 3 | `pulse-city-v2` | custom transform, city packs (incl. Golden-Hour) | running 1.0.2, group `outliers_pulse-city-v1` |
| 4 | `open-meteo-feed` | custom **Input Connector**: live Open-Meteo rain, air and tide → `raw.context.v1` | running 1.0.3 |
| 5 | `fleetpulse-quality` | custom transform, data quality and schema drift | running 1.0.1, group `outliers_quality-v1` |
| 6 | `fleetpulse-notary` | custom transform, Merkle-sealed checkpoints | running 1.0.1, group `outliers_notary-v1` |
| 7 | `partner-gateway` | custom **Output Connector**: `partner.request` on `workflow.v1` → HTTPS webhooks (dry-run without URLs) | running 1.0.1, group `outliers_partner-gateway-v1` |
| 8 | `fleet-sim-2` | prebuilt Data Simulator (Telematics, 3000 ms) → `raw.vehicle.v1` | running (with probe-telematics ≈ 62 records/min) |
| – | `urgent-filter` | prebuilt Filter → reserved 10th topic | optional |

**8 of 10 slots are used, all Running, 0 errors** (3 input, 4 transform, 1 output); the two superseded nodes were deleted and 2 slots stay spare. Every client follows rulebook §07 *plan for reconnects*: bounded reconnect backoff, idempotent lz4 producers with retries, and no crash on a full queue.

**Why the Condense canvas shows few lines:** Condense draws edges from the direction-marked topic fields of its prebuilt connectors (e.g. the Data Simulator's *Output Topic*). Custom applications can only declare String / Integer / Password / Boolean / Float variables, so a custom node cannot mark a topic as input or output. Each transform's exact topics are in its `topology.json`, and the app's `/flow` page draws the complete, live topology from them. Deploy steps: [docs/CONDENSE-PIPELINE-GUIDE.md](docs/CONDENSE-PIPELINE-GUIDE.md).

Every custom transform ships a `topology.json` with its exact topics and accepts `INPUT_TOPICS`, so the topics can be
declared on the Condense node and the canvas draws the full graph. Condense build servers cannot reach PyPI, so each
transform vendors the official `confluent_kafka` wheel (sha256-pinned). The step-by-step wiring for the submission
image is in **[docs/CONDENSE-PIPELINE-GUIDE.md](docs/CONDENSE-PIPELINE-GUIDE.md)**; the app's own live diagram is
`/flow` → **Export PNG**.

**Run against Condense (`FP_MODE=kafka`):** put the organiser credentials in a git-ignored `.env` (`FP_MODE=kafka`,
`FP_KAFKA_BOOTSTRAP`, `FP_KAFKA_USERNAME`, `FP_KAFKA_PASSWORD`, `FP_KAFKA_PREFIX=outliers_`) and start as below. The
annunciator reads **Condense · live** once the transforms' outputs arrive; if Condense stops consuming, the identical
code fails over in-process and the header says so. Runbook: [docs/condense-deploy.md](docs/condense-deploy.md).

## The decision loop

```mermaid
sequenceDiagram
  autonumber
  participant V as Van EV-07
  participant K as Kafka (raw.*)
  participant T as fleetpulse-processor (Condense)
  participant A as Control room
  participant D as Dispatcher
  participant P as Partners (workflow.v1)
  V->>K: vehicle.gps / vehicle.ev / road.status
  K->>T: consume (group outliers_processor-v1)
  T->>T: A-B validate · C enrich · D window · E risk + constraints
  T-->>A: state.v1 trip.state (R 82, ETA +12 min, ranked options)
  T-->>A: alerts.v1 alert.opened (after 30 s above threshold)
  T-->>P: workflow.v1 partner.request (insurer, CPO, shipper...)
  D->>A: Approve "handoff to EV-02"
  A->>K: raw.ops.v1 action.review (request_id, state_version)
  K->>T: recompute with the decision
  T-->>A: state.v1 on time · alerts.v1 alert.resolved
  P-->>K: raw.ops.v1 partner replies change the next decision
```

Stale decisions return 409 and infeasible ones 422; `request_id` makes approvals idempotent.

## Features

| Area | What FleetPulse does |
|---|---|
| **Stream engine** | Stages A to F in `condense/fleetpulse-processor`, deterministic, batch coalescing and change suppression (0.33 state outputs per input) |
| **Risk and explanation** | Six-factor R with points per cause, provisional state, hysteresis, "why it changed" sentences, lineage to input events |
| **Recovery** | Ranked feasible options, hard constraints, Domino View knock-on cost, First-Attempt Guard, counterfactual replay |
| **Fleet health** | Trend-based time to critical, IsolationForest anomaly model, warranty pre-assessment, realistic 3D twin with x-ray |
| **EV charging** | Arrival SoC vs reserve, Charger Truth Layer (ghost and derated chargers from the fleet's own sessions), smart overnight plan, OSM public chargers |
| **Yard** | Bay holds with conflict detection and nearest free intervals, dock plan, Gantt, utilisation heat strip |
| **City** | Crowd-sensed flood cells from probe-speed collapse, live tide and rain, Cargo Shield (GPS spoof, energy drain), heat and duty advisories |
| **Safety** | Harsh-event patterns into the S factor, context-fair driver scores, Dashcam Vision: camera-explained brakes are `JUSTIFIED_BY_VISION` and never count against the driver |
| **Emergency** | Golden-Hour crash response in pulse-city: impact detection, nearest trauma hospital, golden-hour clock, ambulance corridor with van yield advisories, sealed FNOL to the insurer |
| **Charge Exchange** | Low-reserve EVs bid for ports inside the transform; the book clears by need, priced by tariff × time of day × queue, and is measured against first-come-first-served |
| **Impact** | Audited per-decision outcomes vs "continue and wait": late minutes, ₹ and kg CO₂ avoided, first attempts saved |
| **Agent War Room** | Five role agents (Dispatch, Energy, Yard, Customer, Insurer) debate one delivery from live evidence; each turn is `agent.turn` on Kafka; a human approves |
| **Ecosystem** | Seven sandbox companies, each its own consumer group, replying through the stream; Ecosystem Theatre with measured latency |
| **Maps** | City Twin (deck.gl trails, risk tiles, charger and bay columns), 3D OSM buildings lit by the computed sun, Night / Satellite / Day, 3D toggle, gliding van glyphs, hover cards |
| **Insights** | Sankey (hub → cause → outcome), risk landscape scatter, factor heatmap, automation donut, hub bullet charts, model quality |
| **Assistant** | Claude tool-runner copilot when configured; otherwise an intent engine (semantic + lexical + fuzzy, 28 intents, Hinglish) with confidence, deep links and follow-ups; voice in and out |
| **Automation** | Risk-tiered: autonomous, auto with undo, human required; Scenario Lab to inject closures, floods, outages |
| **Field apps** | Driver PWA (next stop, navigation hand-off, handoffs, voice reports), customer tracking (honest window, reschedule, privacy) |
| **Exports** | Evidence packs (sha256-sealed), partner packets, shift handover, GeoJSON, ICS, Prometheus `/metrics` |

Each feature has an explainer (problem → how it works → code → try it → limits): [docs/features/](docs/features/README.md).

## Trust: data quality and tamper evidence in the stream

- **`fleetpulse-quality`** turns the dead-letter topic into an instrument: per-source health, reject rate, and a
  **schema-drift alert** the first time a source fails in a new way. Try `/quality` → *Inject malformed batch*.
- **`fleetpulse-notary`** hashes every alert and partner request (SHA-256 of canonical JSON) and seals Merkle
  checkpoints chained to each other. The app re-verifies each checkpoint from its own event log, and `/notary`
  recomputes it **in your browser** with WebCrypto. The tamper drill changes one digit and shows the root break.
- **Audit ledger:** every decision and alert in a hash chain, `GET /api/ledger/verify`.
- **Honesty:** the header always states where decisions are computed (Condense, Kafka runner, in-process); synthetic and
  sandbox data are labelled on screen.

## Run it

**Requirements:** Python 3.12 (3.11+ works), Node 20+.

```bash
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt
.venv/bin/uvicorn backend.app.main:app --port 8000
```

```bash
cd landing && npm install && npm run dev
```

Open `http://localhost:5173` (landing) → **Open the control room** → `/hub`. On Windows use `.venv\Scripts\` instead of
`.venv/bin/`, and run `npm install` from inside `landing/`. Add `?demo=1` to any route for the guided 8-beat tour.

**Production build:** `cd landing && npm run build`; the API then serves the built apps from `landing/dist`.

## Configuration

Environment variables or a git-ignored `.env` (see [.env.example](.env.example)). Never commit credentials.

| Variable | Default | Purpose |
|---|---|---|
| `FP_MODE` | `local` | `local` runs the transforms in-process; `kafka` produces to and consumes from Condense |
| `FP_SIM_SPEED` | `4` | scenario seconds per wall-clock second |
| `FP_DATABASE_URL` | SQLite file | SQLAlchemy URL (PostgreSQL supported) |
| `ANTHROPIC_API_KEY` | none | enables the Claude copilot; without it the intent engine answers |
| `FP_KAFKA_BOOTSTRAP` `FP_KAFKA_PREFIX` `FP_KAFKA_USERNAME` `FP_KAFKA_PASSWORD` | none | Condense-managed Kafka (team prefix `outliers_`) |
| `TOPIC_PREFIX` `INPUT_TOPICS` `FP_RUNTIME` | | set on each Condense transform (see the guide) |

## Repository layout

```text
fleetpulse/
├── condense/
│   ├── fleetpulse-processor/   # main transform, stages A-F (Condense custom transform)
│   ├── pulse-city/             # city packs transform
│   ├── fleetpulse-quality/     # data-quality + schema-drift transform
│   └── fleetpulse-notary/      # Merkle-sealed checkpoint transform
├── generator/                  # seeded synthetic scenarios (S1 disruption, baseline, malformed)
├── backend/app/                # FastAPI: projector, WebSocket hub, features, AI (copilot, intents, RAG, anomaly), routers
├── landing/src/
│   ├── components/ three/      # landing page and its 3D city
│   ├── apps/                   # persona apps, maps, charts, 3D, assistant
│   ├── clones/                 # 7 sandbox partner apps
│   └── styles/                 # glass-cockpit tokens and fonts
├── docs/                       # architecture, contracts, ADRs, feature explainers, guides, playbook
├── scripts/smoke.sh            # end-to-end API smoke test (make smoke)
├── Makefile                    # setup · test · backend · frontend · demo · smoke
├── tests/                      # pytest suite
└── frontend/                   # pre-window prototype (retired, disclosed)
```

## Quality: tests and measured results

- **84 tests** (`pytest -q tests` or `make test`): canonical numbers of the solution concept, constraints, idempotency,
  hysteresis, pulse-city rules, Charger Truth, Impact Scorecard, Golden-Hour, War Room, Dashcam Vision, Charge Exchange, RAG retrieval, quality and notary transforms (Merkle shapes, chain, tamper detection),
  and 15 unseen assistant paraphrases. CI also type-checks and builds the frontend.
- **Measured on the simulator** ([docs/ml/metrics.json](docs/ml/metrics.json)): ETA error 12.4 min GPS-only → 4.4 min
  rules → 3.4 min ML; late-delivery F1 0.88; ingest to projection p95 ≈ 11 ms; ledger tamper detection; a five-way bay
  race yields exactly one hold.
- **Kafka efficiency** after batch coalescing and change suppression: 80 % fewer trip states, 78 % fewer bytes, lag
  drains to 0 at 250m CPU in Condense.

## Design system

The UI is a **glass cockpit**: graphite instrument panels, Barlow for words and Airbus's B612 for every figure, colour
used only as a role (green normal, cyan selected, magenta active route, amber caution, red warning), state shown by line
form as well as colour, physically lit 3D and no glow. Tokens, components and rules: [DESIGN.md](DESIGN.md).

## Built vs planned

| Status | Items |
|---|---|
| **Built and running** | Impact Scorecard, Agent War Room, Golden-Hour crash response, Dashcam Vision, Charge Exchange, transform A to F, pulse-city, fleetpulse-quality, fleetpulse-notary, explainable risk, constraint-checked recovery, action loop, First-Attempt Guard, Domino View, counterfactual replay, Charger Truth, flood risk, Cargo Shield, 7 partner sandboxes, Theatre, X-Ray, pipeline canvas, City Twin, persona apps, driver PWA, customer tracking, copilot + intent engine, audit ledger, ML second opinion |
| **Ready to deploy** | processor and pulse-city redeploys with the new features; fleetpulse-quality and fleetpulse-notary in the Condense workspace; second Data Simulator ([guide](docs/CONDENSE-PIPELINE-GUIDE.md), [runbook](docs/condense-deploy.md)) |
| **Planned, not built** | Driver Drive Mode, Dashcam Moment 3D reconstruction, Lifeline 108 clone, Battery Passport, cold chain ([plan](docs/next/FEATURE-PLAN.md)) |

**Limits:** all data synthetic; partners fictional; OSM building heights in Mumbai are patchy and the sun is computed;
the notary chain is not anchored outside Condense.

## Documentation

| | |
|---|---|
| [Submission write-up](docs/WRITEUP.md) | the one-page case for the judges |
| [Complete explainer](docs/EXPLAINER.md) | the hackathon, the problem, every feature in plain language |
| [Architecture](docs/architecture.md) · [Event contracts](docs/event-contracts.md) · [API](docs/api.md) | how it fits together |
| [Decisions (ADRs)](docs/decisions/README.md) | why each major choice was made |
| [Feature explainers](docs/features/README.md) | one page per feature |
| [Condense pipeline guide](docs/CONDENSE-PIPELINE-GUIDE.md) · [deploy runbook](docs/condense-deploy.md) | wiring and running in Condense |
| [Testing](docs/testing.md) · [Data and licences](docs/data.md) · [Build log](docs/build-log.md) | evidence |

## Disclosures

- **Frontend reuse:** the static control room in `frontend/` (excluding `frontend/live/`) was prepared before the build
  window as a design prototype and is now retired; see [frontend/REUSE.md](frontend/REUSE.md).
- **Built during the window (28 to 29 Nov 2026):** transforms, generator, backend, landing, persona apps, AI, tests, docs.
- **AI tools:** Claude Code (Anthropic) assisted with code and docs; output was reviewed and verified with the test suite
  and live runs. The pre-window frontend was produced with OpenAI Codex. See [docs/ai-disclosure.md](docs/ai-disclosure.md).
- **Data:** all vehicles, trips, roads, bays, chargers and messages are synthetic; plates are format-only placeholders;
  partner APIs are sandboxed; emission factors are illustrative.
- **Third party:** open-source libraries per `backend/requirements.txt` and `landing/package.json`; fonts Barlow and B612
  (SIL OFL); map data © OpenStreetMap contributors via OpenFreeMap; satellite imagery © Esri, Maxar, Earthstar
  Geographics; weather and air quality by Open-Meteo (CC BY 4.0); React Bits components (MIT).

## Contributing, security, license

Contributions welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). Report
vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).
Licensed under the [MIT License](LICENSE).

<sub>Keywords: real-time fleet management, last-mile delivery, Apache Kafka, Condense, stream processing, event-driven
architecture, explainable AI, delivery risk scoring, EV charging, predictive maintenance, digital twin, geospatial
analytics, MapLibre, deck.gl, three.js, React, FastAPI, Merkle tree, data quality, schema drift, Mumbai, logistics.</sub>
