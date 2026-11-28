# FleetPulse

**Real-time fleet disruption intelligence for urban delivery dispatchers — built for Condense.**

> Configure 2026 (Condense × Bosch MPS) · Fleet management · Vehicle health · EV charging · Loading zones · Driver safety

Urban delivery dispatchers see GPS, vehicle health, road congestion, loading-bay occupancy and EV charge as
separate alerts. FleetPulse correlates these streams into **one explainable delivery-risk score per trip**,
proposes **feasible, constraint-checked recovery actions** for a human to approve, and turns the same stream
into **ready-made evidence for every company around the delivery** (shipper, insurer, OEM, charge-point
operator, tax authority, end customer).

New here? Read the **[complete explainer](docs/EXPLAINER.md)** first.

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
| `landing/` | 3D landing experience (React, three.js, framer-motion, Lenis) |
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
