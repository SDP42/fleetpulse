<div align="center">

# FleetPulse

### Real-time fleet disruption intelligence for urban delivery, decided inside a Condense stream

**One explainable risk per delivery · constraint-checked recovery a human approves · evidence for every company around the trip**

[![CI](https://github.com/SDP42/fleetpulse/actions/workflows/ci.yml/badge.svg)](https://github.com/SDP42/fleetpulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4fd18b.svg)](LICENSE)
![Condense](https://img.shields.io/badge/Condense-8%20connectors%20running-3b82f6)
![Kafka topics](https://img.shields.io/badge/Kafka%20topics-9%20of%2010-231F20?logo=apachekafka&logoColor=white)
![Tests](https://img.shields.io/badge/tests-89%20passing-4fd18b)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776AB?logo=python&logoColor=white)
![Node 20+](https://img.shields.io/badge/node-20%2B-339933?logo=node.js&logoColor=white)
![React 19](https://img.shields.io/badge/react-19-61DAFB?logo=react&logoColor=black)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)

*Configure 2026 · Condense × Bosch Mobility Platforms & Solutions · team **Outliers***

*Fleet management · vehicle health · EV charging · geofencing and alerts · driver safety · last-mile logistics*

<p align="center"><b><a href="https://youtu.be/FaheiiMyM7Y">▶ Demo video on YouTube (4:53)</a></b> (<a href="https://github.com/SDP42/fleetpulse/releases/download/v1.0.0/FleetPulse-Demo-Outliers.mp4">MP4</a>) · <b><a href="docs/submission/FleetPulse-Submission.pdf">Submission report (PDF, 25 pages)</a></b> · <a href="docs/WRITEUP.md">Write-up</a> · <a href="docs/images/architecture.png">Architecture</a></p>

<img src="docs/images/landing.webp" alt="FleetPulse landing page: the live highest-risk delivery over a physically lit 3D city" width="100%" />

</div>

---

## Contents

1. [Submission at a glance](#1-submission-at-a-glance)
2. [The problem and who it is for](#2-the-problem-and-who-it-is-for)
3. [The solution](#3-the-solution)
4. [Running on Condense: proof](#4-running-on-condense-proof)
5. [Architecture](#5-architecture)
6. [How Condense and Kafka are used](#6-how-condense-and-kafka-are-used)
7. [The decision loop](#7-the-decision-loop)
8. [The product, screen by screen](#8-the-product-screen-by-screen)
9. [Features](#9-features)
10. [Trust: data quality and tamper evidence in the stream](#10-trust-data-quality-and-tamper-evidence-in-the-stream)
11. [Reproduce the demo](#11-reproduce-the-demo)
12. [Configuration](#12-configuration)
13. [Data generator](#13-data-generator)
14. [Quality: tests and measured results](#14-quality-tests-and-measured-results)
15. [Rules compliance](#15-rules-compliance)
16. [Built vs planned, limitations, next steps](#16-built-vs-planned-limitations-next-steps)
17. [Repository layout](#17-repository-layout)
18. [Documentation](#18-documentation)
19. [Team and declarations](#19-team-and-declarations)
20. [License](#20-license)

---

## 1. Submission at a glance

Everything the rulebook (§10) asks for, in one place.

| # | Required item | Where |
|---|---|---|
| 01 | Team, members, leader contact | Team **Outliers** · members in [§19](#19-team-and-declarations) · team ID and leader contact are in the submission form |
| 02 | Title, description, target user, problem | **FleetPulse**: real-time disruption intelligence for urban delivery fleets. Target user: the **dispatcher / fleet operations lead** of a Mumbai last-mile fleet. [§2](#2-the-problem-and-who-it-is-for) |
| 03 | Condense pipeline / judge access | Condense workspace **Outliers** → *Pipelines*: 8 connectors running ([§4](#4-running-on-condense-proof)). Judge access is arranged through the organisers on Discord; no passwords are in this repo or the form |
| 04 | Architecture diagram | [docs/images/architecture.png](docs/images/architecture.png) (also [SVG](docs/images/architecture.svg)), [§5](#5-architecture) |
| 05 | Demo video (≤ 5 min) | [YouTube](https://youtu.be/FaheiiMyM7Y) · [MP4 download](https://github.com/SDP42/fleetpulse/releases/download/v1.0.0/FleetPulse-Demo-Outliers.mp4) (4:53 pitch: hook, problem, insight, Condense + Kafka, live demo, proof, ask; female voiceover, captions). Simulated parts are stated in the video |
| 06 | Public repo and commit SHA | `https://github.com/SDP42/fleetpulse` · the judged SHA is the one entered in the form |
| 07 | README with setup, dependencies, variables, generator, reproduction | This file: [§11](#11-reproduce-the-demo), [§12](#12-configuration), [§13](#13-data-generator) |
| 08 | Write-up | [docs/WRITEUP.md](docs/WRITEUP.md) and the 25-page [submission report (PDF)](docs/submission/FleetPulse-Submission.pdf): problem, solution, Condense use, personas, features, stack, challenges, limitations, next steps |
| 09 | Declarations: reused code, licences, AI tools, outside help | [§19](#19-team-and-declarations), [docs/ai-disclosure.md](docs/ai-disclosure.md), [frontend/REUSE.md](frontend/REUSE.md), [docs/data.md](docs/data.md) |
| 10 | Live app (optional) | Runs locally with one command ([§11](#11-reproduce-the-demo)); the stream itself runs live in Condense |

## 2. The problem and who it is for

**User:** the dispatcher, or fleet operations lead, of an urban delivery fleet in Mumbai (vans, many of them EVs, on
promised delivery windows).

**Problem:** the dispatcher watches GPS, CAN health, congestion, loading-bay occupancy, EV battery, chargers, weather and
driver behaviour as **separate alerts**. None of them answers the two questions that matter:

- *Which delivery will actually miss its promise, and why?*
- *What can I still do about it that is actually feasible?*

So a late delivery is noticed after it is late. Monsoon waterlogging, "ghost" chargers that look free but deliver
nothing, failed first attempts and crashes make it worse, and every party around the trip (customer, insurer,
charge-point operator, dealer, shipper, city control room) learns late and separately.

## 3. The solution

FleetPulse fuses those streams **inside a Condense pipeline** into:

1. **One explainable risk per delivery.** `R = 100 × (0.35 D + 0.20 H + 0.15 E + 0.10 C + 0.10 L + 0.10 S)`
   (delay, vehicle health, energy, congestion, loading bay, safety), broken into points per cause, provisional when an
   input is missing, with alert hysteresis so nothing flaps.
2. **Ranked recovery a human approves.** Handoff, alternate route, alternate bay, charging stop or wait, each checked
   against hard constraints (energy reserve, vehicle health, availability, bay fit, feed freshness) and its knock-on cost
   for other deliveries. **Approve** goes back through Condense as an event and is re-decided in the stream.
3. **Evidence for everyone around the trip.** The transform decides which party must hear about each change and fans it
   out through Kafka: charge-point operator, dealer, insurer, shipper, customer chat, ward control room, e-way bill desk.
   Their replies flow back through the stream and change the next decision.
4. **Measured outcomes, not just alerts.** Every approved decision is compared with "continue and wait" and written to a
   hash-chained ledger: late minutes, ₹ penalties and kg CO₂ avoided, failed first attempts prevented.

> All data is synthetic and every partner is a fictional sandbox company. Nothing is filed, charged, claimed or
> controlled in the real world (rulebook §03 "stay in a sandbox", §14).

## 4. Running on Condense: proof

The whole decision pipeline runs in the team's Condense workspace **Outliers**. Verified on 29 Nov 2026 at 18:55 IST
from the Condense console **and** from Kafka itself:

<img src="docs/images/condense-pipeline.webp" alt="Condense Pipeline Services and Topology: 8 connectors (3 input, 4 transform, 1 output), all Running, 0 errors" width="100%" />

<sub>Condense → Pipelines: 8 services, **8 Running, 0 Error**: 3 input connectors, 4 custom transforms, 1 output connector.</sub>

<img src="docs/images/condense-processor.webp" alt="fleetpulse-processor-v2 in Condense: version 1.0.6 Running, CPU about 250 millicores, memory 86 MiB" width="100%" />

<sub>`fleetpulse-processor-v2` (stages A to F) running version 1.0.6 in Condense, steady at its 250m CPU request.</sub>

| Check | Result |
|---|---|
| Condense nodes | 8 of 10 allowed, all **Running**, 0 errors |
| Consumer groups | `outliers_processor-v1`, `outliers_pulse-city-v1`, `outliers_quality-v1`, `outliers_notary-v1`, `outliers_partner-gateway-v1`: all **STABLE**, 1 Condense member each |
| Self-reported runtime | every custom connector publishes `pipeline.metrics` on `state.v1` with `runtime: condense` |
| Data flowing (2-minute sample) | `raw.vehicle.v1` 121 · `raw.context.v1` 2 · `state.v1` 258 · `workflow.v1` 13 · `alerts.v1` 7 · `rejected.v1` 23 |
| In the app | header annunciator reads **Condense · live**; `/flow` labels each transform CONDENSE; `GET /api/pipeline/connectors` returns the live count |

## 5. Architecture

<img src="docs/images/architecture.png" alt="FleetPulse architecture: sources, Kafka input topics, the Condense workspace with 3 input connectors, 4 transforms and 1 output connector, Kafka output topics and consumers, with the closed decision loop" width="100%" />

```mermaid
flowchart LR
  subgraph SRC[Sources]
    GEN[Synthetic fleet<br/>seeded generator, 41 vans]
    APP[Driver + customer apps]
    CLN[7 partner sandboxes<br/>replies]
    OMA[Open-Meteo APIs<br/>rain, air, tide]
  end
  subgraph IN[Kafka input topics]
    RV[raw.vehicle.v1]
    RO[raw.ops.v1]
    RI[raw.infra.v1]
    RC[raw.context.v1]
  end
  subgraph CD[Condense workspace · Outliers · 8 nodes]
    SIM1[probe-telematics<br/>Data Simulator]
    SIM2[fleet-sim-2<br/>Data Simulator]
    OMF[open-meteo-feed<br/>custom input]
    FP[fleetpulse-processor-v2<br/>A ingest · B validate · C enrich<br/>D window · E risk + constraints · F route]
    PC[pulse-city-v2<br/>flood · Cargo Shield · heat · duty · Golden-Hour]
    QU[fleetpulse-quality<br/>scorecards · schema drift]
    NO[fleetpulse-notary<br/>Merkle-sealed checkpoints]
    PG[partner-gateway<br/>custom output]
  end
  subgraph OUT[Kafka output topics]
    ST[state.v1]
    AL[alerts.v1]
    RJ[rejected.v1]
    WF[workflow.v1]
    ML[ml.v1]
  end
  subgraph USE[Consumers]
    API[FastAPI projector<br/>WebSocket · REST · ledger]
    UI[Control room + field apps]
    PGR[7 partner consumer groups]
    HOOK[Partner HTTPS webhooks]
  end
  GEN --> RV & RO & RI
  APP --> RO
  CLN --> RO
  OMA --> OMF --> RC
  SIM1 & SIM2 --> RV
  RV & RO & RI & RC --> FP
  RV & RC --> PC
  FP --> ST & AL & RJ & WF
  PC --> AL & WF & ST
  RJ --> QU
  ST -. metrics .-> QU
  QU --> ST & AL
  AL & WF --> NO
  NO --> ST
  WF --> PG --> HOOK
  ST & AL & RJ & WF --> API
  API --> ML
  API --> UI
  WF --> PGR
  PGR -. replies .-> RO
  UI -. approvals .-> RO
```

**Principles**

- **The decision is computed in the stream, not in the app.** Validation, enrichment, windowing, correlation, risk,
  constraints and routing all run in the Condense transforms; the backend only projects their outputs and records
  human commands.
- **Closed loop.** Approvals, voice reports and partner replies return as `raw.ops.v1` events and are re-decided in
  Condense.
- **Lineage and idempotency.** Every output carries its input event IDs; duplicates are suppressed by event ID;
  approvals are idempotent by `request_id` and rejected when stale (409) or infeasible (422).
- **Honest runtime.** The same transform code runs in Condense, as a local Kafka runner, or in-process, and the UI
  always says which.

More: [docs/architecture.md](docs/architecture.md) · [event contracts](docs/event-contracts.md) · [ADRs](docs/decisions/README.md).

## 6. How Condense and Kafka are used

### Topics: 9 of 10 (team prefix `outliers_`, one kept spare)

New features add **event types**, never topics.

| Topic | Producer → consumer | Carries |
|---|---|---|
| `raw.vehicle.v1` | generator, 2 Condense Data Simulators → processor, pulse-city | GPS, CAN health, EV state, impacts, dashcam labels |
| `raw.ops.v1` | apps, dispatcher, partner replies → processor | plans, approvals, reports, reschedules, `partner.*` replies, charge orders |
| `raw.infra.v1` | generator → processor | bays, chargers, `charger.observed` sessions, roads |
| `raw.context.v1` | `open-meteo-feed` (Condense), generator → processor, pulse-city | live weather, air quality, tide, closures |
| `state.v1` | transforms → app, quality | `trip.state`, `pipeline.metrics`, `charger.truth`, `quality.scorecard`, `ledger.checkpoint` |
| `alerts.v1` | transforms → app, notary | alert lifecycle, city hazards, `emergency.incident`, `quality.drift` |
| `workflow.v1` | processor stage F, automation → app, 7 partner groups, notary, partner-gateway | `partner.request`, `exchange.fill`, `agent.turn`, approvals |
| `rejected.v1` | stage B → quality | sanitised dead letters (never the payload body) |
| `ml.v1` | ML scoring → consumers | ETA correction, P(late) |

### Connectors: 8 of 10 (rulebook §07: more than 10 can disqualify)

The single source of truth is [`condense/connectors.json`](condense/connectors.json). `make condense-check` fails if the
plan exceeds 10 connectors, uses a topic we did not create, or a custom connector lacks its vendored Kafka wheel.

| # | Connector | Kind | Status (29 Nov, 18:55 IST) |
|---|---|---|---|
| 1 | `probe-telematics` | prebuilt Data Simulator (Telematics, 2000 ms) → `raw.vehicle.v1`; stage B adapts and geofences it | running |
| 2 | `fleet-sim-2` | prebuilt Data Simulator (Telematics, 3000 ms) → `raw.vehicle.v1` | running |
| 3 | `open-meteo-feed` | custom **input connector**: live Open-Meteo rain, air and tide → `raw.context.v1` | running 1.0.3 |
| 4 | `fleetpulse-processor-v2` | custom transform, stages A to F (incl. Dashcam Vision, Charge Exchange) | running 1.0.6 |
| 5 | `pulse-city-v2` | custom transform, city packs (incl. Golden-Hour) | running 1.0.2 |
| 6 | `fleetpulse-quality` | custom transform, data quality and schema drift | running 1.0.1 |
| 7 | `fleetpulse-notary` | custom transform, Merkle-sealed checkpoints | running 1.0.1 |
| 8 | `partner-gateway` | custom **output connector**: `partner.request` → partner HTTPS webhooks (dry-run without URLs) | running 1.0.1 |
| – | `urgent-filter` | prebuilt Filter → the reserved 10th topic | optional, not deployed |

### Engineering on the shared cluster (rulebook §07)

- **Plan for reconnects:** every client uses bounded reconnect backoff (0.5 to 10 s), idempotent lz4 producers with
  retries, and never crashes on a full queue or a transient broker error.
- **Fair usage:** batch coalescing and change suppression cut trip-state output by 80 % and bytes by 78 % (0.33 state
  outputs per input); the processor drains lag to 0 at 250m CPU. Consumer groups and topics all carry the team prefix.
- **No sensitive data:** only synthetic records; dead letters never carry payload bodies; credentials live only in
  Condense *Password* variables and a git-ignored `.env`.
- **Offline builds:** Condense build servers cannot reach PyPI, so each custom connector vendors the official
  `confluent_kafka` wheel (sha256-pinned) and installs with `--no-index`.
- **Observability:** every custom connector publishes `pipeline.metrics` (counters, p95, version, runtime) every 5 to
  20 s; the app turns these into the `/flow` canvas, `/xray` stage funnel and the Connectors KPI.

**Why the Condense canvas shows few lines.** Condense draws edges from the direction-marked topic fields of its prebuilt
connectors (the Data Simulator's *Output Topic*). Custom applications can only declare String, Integer, Password, Boolean
or Float variables, so a custom node cannot mark a topic as input or output. Each transform's exact topics are in its
`topology.json`, and the app's `/flow` page draws the complete live topology from them.

Runbooks: [Condense pipeline guide](docs/CONDENSE-PIPELINE-GUIDE.md) · [deploy runbook and hard-won rules](docs/condense-deploy.md).

## 7. The decision loop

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
  T-->>P: workflow.v1 partner.request (insurer, CPO, shipper ...)
  D->>A: Approve "handoff to EV-02"
  A->>K: raw.ops.v1 action.review (request_id, state_version)
  K->>T: recompute with the decision
  T-->>A: state.v1 on time · alerts.v1 alert.resolved
  P-->>K: raw.ops.v1 partner replies change the next decision
```

## 8. The product, screen by screen

| | |
|---|---|
| <img src="docs/images/hub.webp" alt="City at a glance: the machined 3D Condense instrument and live app instruments" /> **City at a glance `/hub`**: a physically based model of the transform; status lamps follow its own metrics and every live record travels the conduit. | <img src="docs/images/ops.webp" alt="Dispatch: deliveries ranked by risk on a live map with the selected route in magenta" /> **Dispatch `/ops`**: deliveries ranked by risk on the City Twin, why it changed, ranked feasible options, Approve. |
| <img src="docs/images/flow.webp" alt="Pipeline canvas: sources, topics, Condense transforms and consumer groups as a live graph" /> **Pipeline canvas `/flow`**: the full topology with records moving at their measured rate, runtime per transform, connector budget, guided record traces, PNG export. | <img src="docs/images/xray.webp" alt="Pipeline X-Ray: a funnel through stages A to F with live records, record tape and stage latency" /> **X-Ray `/xray`**: inside the processor: stage funnel A to F, suppression and dead-letter, live record tape, stage latency. |
| <img src="docs/images/quality.webp" alt="Data quality: health gauge and history, sources by error code, inject test, drift alerts" /> **Data quality `/quality`**: every source scored by error code, drift markers, the exact data contract, and a one-click malformed-batch test. | <img src="docs/images/notary.webp" alt="Notary chain: Merkle checkpoints and a live Merkle tree with verification" /> **Notary `/notary`**: Merkle-sealed checkpoints from a Condense transform, verified on the server and in the browser; tamper drill. |
| <img src="docs/images/insights.webp" alt="Insights: Sankey of hub to cause to outcome, risk scatter, factor heatmap" /> **Insights `/insights`**: hub → cause → outcome Sankey, risk landscape, factor heatmap, Impact Scorecard, model quality. | <img src="docs/images/yard.webp" alt="Yard: dock plan schematic, bay instruments, Gantt timeline and hourly heat strip" /> **Yard `/yard`**: dock plan, bay instruments, Gantt of holds and inbound ETAs, hourly heat strip. |
| <img src="docs/images/fleet.webp" alt="Fleet health table with a realistic 3D vehicle twin" /> **Fleet `/fleet`**: health per van, time to critical, anomaly score, a 3D vehicle twin with x-ray components. | <img src="docs/images/theatre.webp" alt="Ecosystem Theatre: partner apps reacting to one incident" /> **Theatre `/theatre`**: one incident, seven companies reacting through their own consumer groups, with measured latency. |
| <img src="docs/images/driver.webp" alt="Driver PWA in daylight theme: next stop, navigation hand-off and voice report" /> **Driver PWA `/driver`**: next stop, navigation hand-off, handoffs and voice reports that return as stream events. | <img src="docs/images/landing.webp" alt="Landing page with the live highest-risk delivery" /> **Landing `/`**: the live highest-risk delivery over a lit 3D city; one click into the control room. |

Also: customer tracking `/track` (honest arrival window, reschedule, privacy circle), `/command`, `/city`, `/energy`,
`/safety`, `/exchange`, `/warroom`, and seven sandbox partner apps at `/c/voltgrid`, `/c/servicebay`, `/c/shieldsure`,
`/c/quickkart`, `/c/pulsechat`, `/c/wardroom`, `/c/eway`.

## 9. Features

| Area | What FleetPulse does |
|---|---|
| **Stream engine** | Stages A to F in `condense/fleetpulse-processor`: deterministic, event-ID dedupe, batch coalescing and change suppression |
| **Risk and explanation** | Six-factor R with points per cause, provisional state, hysteresis, "why it changed" sentences, lineage to input events |
| **Recovery** | Ranked feasible options, hard constraints, Domino View knock-on cost, First-Attempt Guard, counterfactual replay |
| **Fleet health** | Trend-based time to critical, IsolationForest anomaly model, warranty pre-assessment, 3D twin with x-ray |
| **EV charging** | Arrival SoC vs reserve; **Charger Truth** (ghost and derated chargers from the fleet's own sessions); smart overnight plan; OSM public chargers |
| **Charge Exchange** | Low-reserve EVs bid for ports inside the transform; the book clears by need, priced by tariff × time of day × queue, measured against first-come-first-served |
| **Yard** | Bay holds with conflict detection and nearest free intervals, dock plan, Gantt, utilisation heat strip |
| **City (pulse-city)** | Crowd-sensed flood cells from probe-speed collapse plus live tide and rain; Cargo Shield (GPS spoof, energy drain); heat and duty advisories |
| **Emergency** | Golden-Hour crash response: impact detection, nearest trauma hospital, golden-hour clock, corridor yield advisories, sealed FNOL to the insurer |
| **Safety** | Harsh-event patterns into the S factor, context-fair driver scores; Dashcam Vision marks camera-explained brakes `JUSTIFIED_BY_VISION` so they never count against the driver |
| **Impact** | Audited per-decision outcomes vs "continue and wait": late minutes, ₹ and kg CO₂ avoided, first attempts saved |
| **Agent War Room** | Five role agents (Dispatch, Energy, Yard, Customer, Insurer) debate one delivery from live evidence; each turn is `agent.turn` on Kafka; a human approves |
| **Ecosystem** | Seven sandbox companies, each its own consumer group, replying through the stream; `partner-gateway` delivers the same requests to real HTTPS webhooks |
| **Maps** | City Twin (deck.gl trails, risk tiles, charger and bay columns), 3D OSM buildings lit by the computed sun, Night / Satellite / Day |
| **Assistant** | Claude tool-runner copilot when configured; otherwise an offline intent engine (28 intents, Hinglish) with deep links; voice in and out |
| **Automation** | Risk-tiered: autonomous, auto with undo, human required; Scenario Lab injects closures, floods, outages, crashes |
| **Exports** | sha256-sealed evidence packs, partner packets, shift handover, GeoJSON, ICS, Prometheus `/metrics` |

Each feature has an explainer (problem → how it works → code → try it → limits): [docs/features/](docs/features/README.md).

## 10. Trust: data quality and tamper evidence in the stream

- **`fleetpulse-quality`** turns the dead-letter topic into an instrument: per-source health, reject rate, and a
  **schema-drift alert** the first time a source fails in a new way. Try `/quality` → *Inject malformed batch*.
- **`fleetpulse-notary`** hashes every alert and partner request (SHA-256 of canonical JSON) and seals Merkle
  checkpoints chained to each other. The app re-verifies each checkpoint from its own event log, and `/notary`
  recomputes it **in your browser** with WebCrypto. The tamper drill changes one digit and shows the root break.
- **Audit ledger:** every decision and alert in a hash chain, `GET /api/ledger/verify`.
- **Honesty:** the header always states where decisions are computed (Condense, Kafka runner, in-process); synthetic and
  sandbox data are labelled on screen.

## 11. Reproduce the demo

**Requirements:** Python 3.12 (3.11+ works), Node 20+, `make`. No Kafka credentials are needed for the offline mode.

```bash
git clone https://github.com/SDP42/fleetpulse.git && cd fleetpulse
make demo          # venv + deps, 89 tests, frontend build, then API :8000 and apps :5173
```

In a second terminal, check the live API end to end:

```bash
make smoke
```

Or step by step:

```bash
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt
.venv/bin/uvicorn backend.app.main:app --port 8000          # terminal 1
npm --prefix landing install && npm --prefix landing run dev  # terminal 2
```

On Windows use `.venv\Scripts\` instead of `.venv/bin/`.

**The 5-minute walkthrough**

1. `http://localhost:5173/hub`: every app; the annunciator (top right) says where decisions are computed.
2. `/flow`: the whole stream system as one live graph; press **Follow a record** to walk one event's path.
3. `/ops?trip=TR-09`: delivery DL-17 on EV-07, promised 10:40. Risk in points per cause, options that pass hard
   constraints, **Approve** through the stream.
4. `/theatre`: **Trigger: EV-07 overheats on SEG-12** and watch six partner apps receive their records.
5. `/insights` and `/command`: the Impact Scorecard. `/warroom`, `/exchange`, and Scenario Lab → **Crash** on `/city`.
6. `/quality` → *Inject malformed batch*; `/notary` → verify a checkpoint, then run the tamper drill.
7. Add `?demo=1` to any route for the guided 8-beat recording tour.

**Against Condense (`FP_MODE=kafka`):** copy `.env.example` to `.env`, set `FP_MODE=kafka` and the organiser Kafka
values, then start as above. The annunciator reads **Condense · live** once the Condense transforms' outputs arrive. If
Condense stops consuming, the identical code fails over in-process and the header says so.

**Deploy a connector to Condense:** in a Condense code-server terminal,
`curl -sL https://raw.githubusercontent.com/SDP42/fleetpulse/main/scripts/condense-sync.sh | sh -s <connector-dir>`,
declare the variables in the draft, publish, deploy. `make condense-check` prints the order and the variable names per
connector. Full steps: [docs/condense-deploy.md](docs/condense-deploy.md).

## 12. Configuration

Environment variables or a git-ignored `.env` (template: [.env.example](.env.example)). No secret values are in this
repository.

**Backend and apps**

| Variable | Default | Purpose |
|---|---|---|
| `FP_MODE` | `local` | `local` runs the transforms in-process; `kafka` produces to and consumes from Condense |
| `FP_SIM_SPEED` | `4` | scenario seconds per wall-clock second |
| `FP_DATABASE_URL` | SQLite file | SQLAlchemy URL (PostgreSQL supported) |
| `FP_KAFKA_BOOTSTRAP` | none | Condense-managed Kafka broker `host:port` |
| `FP_KAFKA_USERNAME` / `FP_KAFKA_PASSWORD` | none | SASL/SCRAM credentials (secret, never committed) |
| `FP_KAFKA_SECURITY_PROTOCOL` / `FP_KAFKA_SASL_MECHANISM` | `SASL_PLAINTEXT` / `SCRAM-SHA-512` | Kafka security |
| `FP_KAFKA_PREFIX` | none | team topic prefix (`outliers_`) |
| `ANTHROPIC_API_KEY` | none | optional; enables the Claude copilot, otherwise the offline intent engine answers |

**Condense connectors** (declared in each application draft; `KAFKA_PASSWORD` is a *Password* variable with no default)

| Variable | Used by | Purpose |
|---|---|---|
| `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_USERNAME`, `KAFKA_PASSWORD`, `KAFKA_SECURITY_PROTOCOL`, `KAFKA_SASL_MECHANISM` | all custom connectors | Kafka connection |
| `TOPIC_PREFIX` | all | `outliers_` |
| `FP_RUNTIME` | all | `condense`; reported in `pipeline.metrics` |
| `INPUT_TOPICS` | transforms | optional explicit input list (defaults in `topology.json`) |
| `POLL_S` | open-meteo-feed | poll interval, default 300 s |
| `PARTNER_WEBHOOKS`, `PARTNER_WEBHOOK_DEFAULT` | partner-gateway | optional HTTPS targets; dry-run when unset |

## 13. Data generator

[`generator/`](generator/) produces **seeded, reproducible synthetic scenarios** anchored to Mumbai: 41 vans (EV and
ICE), hubs, deliveries with promised windows, bays, chargers, roads (real geometry via OSRM), drivers and partner
companies. Scenario **S1** plays a morning disruption (EV-07 overheating on SEG-12, congestion, a bay conflict, a low
reserve); a clean baseline and a malformed batch are also included. Live context (rain, air quality, tide) comes from
Open-Meteo. In Condense, two prebuilt **Data Simulators** add Telematics traffic that stage B adapts and geofences
(foreign coordinates are dead-lettered as `OUT_OF_REGION`). Design and licences: [docs/data.md](docs/data.md).

## 14. Quality: tests and measured results

- **89 tests** (`make test` or `.venv/bin/pytest -q tests`): solution-concept numbers, hard constraints, idempotency,
  hysteresis, pulse-city rules, Charger Truth, Impact Scorecard, Golden-Hour, War Room, Dashcam Vision, Charge
  Exchange, RAG retrieval, quality and notary transforms (Merkle shapes, chain, tamper detection), the edge connectors,
  the 10-connector budget check, and unseen assistant paraphrases. CI also type-checks and builds the frontend.
- **Measured on the simulator** ([docs/ml/metrics.json](docs/ml/metrics.json), 600 held-out scenarios): ETA error
  12.4 min GPS-only → 4.4 min rules → 3.4 min ML; late-delivery F1 0.88 (AUC 0.96); ingest to projection p95 ≈ 11 ms; a
  five-way bay race yields exactly one hold.
- **Kafka efficiency in Condense:** 80 % fewer trip states, 78 % fewer bytes, lag drains to 0 at 250m CPU.
- **Commit history:** 360+ granular commits during the build window ([docs/build-log.md](docs/build-log.md)).

## 15. Rules compliance

| Rule | How FleetPulse meets it |
|---|---|
| §03 Run its pipeline on Condense | Ingestion (2 simulators, open-meteo-feed), processing (4 transforms), routing and output (partner-gateway) run in the Condense workspace ([§4](#4-running-on-condense-proof)) |
| §03 Solve a mobility problem | Late deliveries, EV energy, chargers, flooding, crashes and driver fairness for an urban delivery fleet |
| §03 Show real-time behaviour | Event-driven, sub-second decisions; live canvas and stage funnel; no batch path |
| §03 / §14 Stay in a sandbox | Synthetic and licensed data only; partners fictional; nothing controls a vehicle or real infrastructure; crash response models coordination only |
| §07 Team prefix, ACL | Every topic and consumer group starts with `outliers_` |
| §07 ≤ 10 connectors | 8 deployed; `make condense-check` enforces the cap |
| §07 Shared cluster: fair usage, reconnects, no sensitive data | Change suppression, bounded backoff, idempotent producers, sanitised dead letters, no personal data |
| §07 Drafts deleted after 3 h | All code lives in Git; any connector can be rebuilt with `condense-sync.sh` |
| §08 Backend and pipeline built in the window | All of `condense/`, `backend/`, `generator/` and `landing/` built 28 to 29 Nov 2026; pre-window prototype disclosed ([frontend/REUSE.md](frontend/REUSE.md)) |
| §08 Real commit history, AI tools disclosed | Granular history; [docs/ai-disclosure.md](docs/ai-disclosure.md) |
| §10 Submission contents | [§1](#1-submission-at-a-glance) |
| §10 No secrets, permissive licence, public repo | No credentials in the repo or its history; [MIT License](LICENSE) |

## 16. Built vs planned, limitations, next steps

| Status | Items |
|---|---|
| **Built and running in Condense** | fleetpulse-processor (A to F), pulse-city, fleetpulse-quality, fleetpulse-notary, open-meteo-feed, partner-gateway, two Data Simulators |
| **Built in the app** | Impact Scorecard, Agent War Room, Golden-Hour, Dashcam Vision, Charge Exchange, explainable risk, constraint-checked recovery, action loop, First-Attempt Guard, Domino View, counterfactual replay, Charger Truth, flood risk, Cargo Shield, 7 partner sandboxes, Theatre, X-Ray, pipeline canvas, City Twin, persona apps, driver PWA, customer tracking, copilot and intent engine, audit ledger, ML second opinion |
| **Planned, not built** | Driver Drive Mode, Dashcam Moment 3D reconstruction, Lifeline 108 clone, Battery Passport, cold chain ([plan](docs/next/FEATURE-PLAN.md)) |

**Limitations (honest):** all fleet data is synthetic; partners are fictional; money and CO₂ factors are illustrative;
model metrics describe the simulator, not the real world; OSM building heights in Mumbai are patchy and the sun is
computed; the notary chain is not anchored outside Condense; the Condense canvas cannot draw edges for custom nodes
([§6](#6-how-condense-and-kafka-are-used)); the web apps run locally rather than at a hosted URL.

**Next steps:** real telematics and dashcam adapters (CAN, OBD-II, MQTT through Condense connectors), the urgent-alert
filter on the reserved topic, driver Drive Mode, anchoring notary roots externally, multi-city rollout.

## 17. Repository layout

```text
fleetpulse/
├── condense/
│   ├── connectors.json         # the Condense connector budget (single source of truth)
│   ├── fleetpulse-processor/   # main transform, stages A-F
│   ├── pulse-city/             # city packs transform (flood, Cargo Shield, welfare, Golden-Hour)
│   ├── fleetpulse-quality/     # data-quality + schema-drift transform
│   ├── fleetpulse-notary/      # Merkle-sealed checkpoint transform
│   ├── open-meteo-feed/        # custom input connector (live weather, air, tide)
│   └── partner-gateway/        # custom output connector (partner webhooks)
├── generator/                  # seeded synthetic scenarios (S1 disruption, baseline, malformed)
├── backend/app/                # FastAPI: projector, WebSocket hub, features, AI, routers
├── landing/src/                # landing page, persona apps, maps, 3D, assistant, 7 partner clones
├── scripts/                    # smoke.sh, condense-sync.sh, condense_check.py
├── tests/                      # pytest suite (89 tests)
├── docs/                       # write-up, architecture, contracts, ADRs, feature explainers, runbooks, images
├── Makefile                    # setup · test · demo · smoke · condense-check
└── frontend/                   # pre-window prototype (retired, disclosed)
```

## 18. Documentation

| | |
|---|---|
| [Submission write-up](docs/WRITEUP.md) | problem, solution, Condense use, stack, challenges, limitations, next steps |
| [Complete explainer](docs/EXPLAINER.md) | the hackathon, the problem, every feature in plain language |
| [Architecture](docs/architecture.md) · [Event contracts](docs/event-contracts.md) · [API](docs/api.md) | how it fits together |
| [Decisions (ADRs)](docs/decisions/README.md) | why each major choice was made |
| [Feature explainers](docs/features/README.md) | one page per feature |
| [Condense pipeline guide](docs/CONDENSE-PIPELINE-GUIDE.md) · [Deploy runbook](docs/condense-deploy.md) | building and running every connector in Condense |
| [Testing](docs/testing.md) · [Data and licences](docs/data.md) · [Build log](docs/build-log.md) | evidence |
| [Design system](DESIGN.md) | the glass-cockpit visual language |

## 19. Team and declarations

**Team Outliers**

- **Swayam Panchal** ([@SDP42](https://github.com/SDP42))
- **Jeevesh Bodhani**
- **Rishit Lahoti**

**Declarations (rulebook §08, §10 item 09)**

- **Reused code:** the static control-room prototype in `frontend/` (excluding `frontend/live/`) was prepared before the
  build window and is retired; see [frontend/REUSE.md](frontend/REUSE.md). Everything else (Condense connectors,
  backend, generator, apps, tests, docs) was built during the window, 28 to 29 Nov 2026.
- **AI tools:** Claude Code (Anthropic) assisted with code, Condense deployment steps and documentation; every change was
  checked with the test suite, live runs against Condense and Kafka, and review. OpenAI Codex produced the pre-window
  prototype. Details: [docs/ai-disclosure.md](docs/ai-disclosure.md). No event credentials, other teams' code or
  personal data were given to any AI tool.
- **Outside help:** Condense's built-in assistant (VAPR) and the organisers' documentation; no other outside help.
- **Data:** all vehicles, trips, roads, bays, chargers and messages are synthetic; plates are format-only placeholders;
  partner APIs are sandboxed.
- **Third-party licences:** open-source libraries per `backend/requirements.txt` and `landing/package.json`; vendored
  `confluent_kafka` wheel (Apache 2.0); fonts Barlow and B612 (SIL OFL); map data © OpenStreetMap contributors via
  OpenFreeMap (ODbL); satellite imagery © Esri, Maxar, Earthstar Geographics; weather, air quality and tide by
  Open-Meteo (CC BY 4.0); routing by OSRM; React Bits components (MIT).

Contributions: [CONTRIBUTING.md](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) ·
[Changelog](CHANGELOG.md).

## 20. License

Released under the [MIT License](LICENSE).

<sub>Keywords: real-time fleet management, last-mile delivery, Apache Kafka, Condense, stream processing, event-driven
architecture, explainable AI, delivery risk scoring, EV charging, predictive maintenance, digital twin, geospatial
analytics, MapLibre, deck.gl, three.js, React, FastAPI, Merkle tree, data quality, schema drift, Mumbai, logistics.</sub>
