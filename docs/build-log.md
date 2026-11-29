# Build log — Configure 2026 (28 Nov 2026, IST)

A chronological record of what was built, in what order, and why. Times are commit times (IST). Every
entry maps to commits in `git log`; nothing here was built before the window opened except the
disclosed static frontend.

## 09:49 – 09:52 · Foundation
- Created a fresh repository (no history copied from the earlier prototype repo) with MIT license.
- Copied the pre-window static control-room UI into `frontend/` and disclosed it in `frontend/REUSE.md`
  (rules §8 allow reused frontend only with disclosure).
- Wrote the architecture and event contracts first, so every later component had a contract to meet.
- **Why first:** the rules judge "effective use of Condense" at 30 %; designing the topic and connector
  budget up front (6 topics, ≤4 of the 10 allowed connectors) prevents a late disqualification risk.

## 09:54 – 09:59 · Landing experience
- Vite + React + TypeScript, three.js via react-three-fiber, framer-motion and Lenis smooth scroll.
- Procedural, seeded 3D night city (instanced buildings, river, glowing routes, moving vans, data rain)
  with a scroll-driven camera rig through seven keyframes; bloom/aberration/vignette post-processing.
- Sections tell the problem story: six alerts fuse into one decision → pipeline walkthrough → interactive
  risk formula → minute-by-minute DL-17 case → ecosystem orbit → portal transition into the app.
- Fixes after browser review: readability scrim over the city; signal cards fade as they fuse.

## 10:00 – 10:03 · Stream processor (the solution concept, implemented exactly)
- `condense/fleetpulse-processor/` — transport-agnostic stages A–F; `Processor.handle(event)` returns
  `(topic, key, event)` tuples, so the same code runs inside Condense or in-process.
- Validation with bounds checks and sanitized dead letters; versioned synthetic reference data;
  six-factor explainable risk; ETA, energy, constraints, ranked candidates, alert hysteresis.
- Seeded generator for scenario S1 (+ no-disruption baseline + malformed samples).
- Tests assert the concept document's canonical numbers (ETA 10:30, arrival SoC 9.4 %, worked R = 55.4).

## 10:03 – 10:11 · Backend + live loop
- FastAPI, SQLAlchemy, append-only event log with `(run_id, event_id)` uniqueness, versioned projections,
  WebSocket hub with change cursor and gap-triggered re-snapshot, scenario-clock simulator.
- Two real bugs found by exercising the API and fixed: cancelled simulator task never restarted;
  reused run IDs let older persisted versions block new state (fixed with unique run IDs per replay —
  which the spec required anyway).
- Live layer added to the control room: run clock, counters, risk board, raw-topic feed, decisions.
  Two UI bugs fixed (map layers above the dock; repaint replaying a fade-in).

## 10:13 – 10:19 · Ecosystem features + AI
- Counterfactual replay, SLA evidence pack (sha256-sealed), partner packets (insurer FNOL, OEM warranty,
  GLEC carbon ledger, e-way bill Part-B, multilingual customer ETA, OCPI-style charger request).
- Playbook knowledge base; TF-IDF retrieval; IsolationForest anomaly model; Claude tool-runner copilot
  with an offline planner fallback (no credentials on the build machine).

## 10:20 – 10:24 · More unique features
- Crowd-sensed monsoon waterlogging detection inside the processor (fleet as a city flood sensor),
  anonymised city feed, driver fair-score, battery usage certificate, festival surge digital twin,
  trip lineage. Surge model rewritten after its first output was unrealistic (12 % on-time).

## 10:24 – 10:26 · Risk-tiered automation
- Policy catalogue: autonomous / auto-with-undo / human-required / prohibited, with runtime escalation.
- Engine reacts to every projected output; undo windows; approvals; full audit log.

## 10:26 – 10:30 · Data quality, ML/DL, pre-trained models
- Labeled scenario generator with hidden ground truth; models trained on features produced by the real
  processor; held-out evaluation vs rules and a GPS-only ablation (see [testing.md](testing.md)).
- Hybrid RAG with pre-trained `BAAI/bge-small-en-v1.5` embeddings; contextual chunking; a reranker was
  tried and rejected because it did not improve the failing case (documented in ADR-009).

## 10:32 – · Open data and documentation
- OpenStreetMap charging-station fetcher (ODbL) with Overpass backoff; nearest-public-charger lookup.
- This documentation set.

## 10:33 – 10:50 · Documentation, integrations, automation UI
- Documentation set: index, build log, 11 ADRs, 21 feature explainers, generated API reference, data &
  licenses, testing, AI disclosure.
- Integrations: live Open-Meteo weather and OSRM routing (real, free, licensed); partner sandbox clones
  modelled on OCPI 2.2.1, the NIC e-way bill Part-B update, FNOL intake, dealer booking, messaging, yard
  and city inboxes; automation now performs real HTTP calls to them and records responses; open exports
  (GeoJSON, ICS calendar, Prometheus `/metrics`, Slack/Discord-compatible webhook).
- Automation Center in the control room: decisions by tier, undo countdowns, approve/reject/undo,
  policy table, integration registry.
- Bugs found and fixed: hazard broadcast never triggered (checked the wrong field); Prometheus route
  collided with JSON metrics; stale sandbox holds across runs; uvicorn `--reload` watched `.venv` and
  restarted the server in a loop after a dependency install (reload now limited to source folders);
  Overpass query broken by whitespace stripping (8 OSM stations fetched after the fix).
- GitHub language bar stuck on its first analysis (`size: 0` from the API) — added `.gitattributes`
  hints and toggled the default branch; waiting on GitHub's background re-index.

## 10:55 – 11:10 · Trust, connected apps and the Scenario Lab
- "Why it changed": per-component risk attribution between consecutive states, streamed live and stored.
- Hash-chained audit ledger covering actions, automation, partner calls, alerts, hazards, lab, customers, drivers.
- Scenario Lab with a plain-English command parser; customer tracking page with signed links and a reschedule
  loop that moves the promise inside the pipeline; installable driver PWA with handoffs and field reports.
- Pipeline SLO (ingest→projection p95 ≈ 11 ms) and data-quality scorecard; generated shift handover report.
- Fixes driven by what the new features revealed: LOW_RESERVE flapping (hysteresis), pending approvals that
  outlived their need (auto-expire on recovery), UTC times in summaries (IST), automation panel wiping typed input.

## 11:10 – 11:35 · Planning tools, live demo and the explainer
- Smart charging planner (−16.7 % overnight cost by avoiding the evening peak), atomic loading-bay booking
  (5-way race → one hold), predictive maintenance (time to threshold), promise engine (keepable windows).
- Live demo: 11-beat narrated simulation driven by live numbers; live pipeline visualiser animating real events.
- `docs/EXPLAINER.md`: the hackathon brief, our problem, solution and every feature in plain language.

## Sat 28 Nov 17:10 – · v2 "One stream, a whole city" (plan: docs/next/)
- Diagnosed the "Kafka · local failover" pill: raw topics grow (+206 records / 12 s) but `outliers_processor-v1` has
  **no members**, so no transform is consuming; the API's in-process copy was correctly covering. Deploying the
  transform in the Condense workspace is the fix (needs the workspace sign-in).
- The transform now publishes `pipeline.metrics` (per-stage counts, p50/p95, rejects by reason, runtime) to state.v1
  every 5 s; `/api/pipeline/live` adds topic end offsets and consumer-group lag; the header pill has three honest
  states with a measured reason ([features/pipeline-status.md](features/pipeline-status.md)).
- City Twin (deck.gl) on /ops, /command, /city and /energy: risk trails, risk-density hexes, charger/bay columns,
  flood pulses; maps clip their markers ([features/city-twin.md](features/city-twin.md)).
- Fixed a CPU-starvation bug: scikit-learn/OpenMP thread pools spun on every core (≈290 % CPU) for single-row
  predictions, so `/api/runs/current/fleet` took 22 s and screens showed empty panels. Thread pools are now 1;
  the same call takes 0.06 s.
- Pipeline X-Ray (/xray): live particles per record, transform-measured stage panels, real offsets and group lag, event inspector ([features/pipeline-xray.md](features/pipeline-xray.md)).
- Sandbox City: transform fans out `partner.request` to workflow.v1; seven fictional clones (/c/*) are separate consumer groups whose replies go back through stages B/E ([features/sandbox-city.md](features/sandbox-city.md)).
- Fixed panels jumping under the map at 110–150 % browser zoom (drawer header moved below the map at ≤1180 px): fluid side panels on /ops, /command, /city; twin legend collapses to icons on narrow maps.
- City Twin v2.1: extruded OSM buildings, map light from the computed sun for the run clock, cinematic flight on selecting a delivery.
- Ecosystem Theatre (/theatre): twin + Condense node, 8 partner tiles, measured beams and latency chips; one-click cascade reached 6 partners in 0.1–2.3 s ([features/ecosystem-theatre.md](features/ecosystem-theatre.md)).
- P0-2b: /track has no horizontal scroll at 375 px and shows a privacy circle; /driver draws the road the van is driving from its position; /insights charts are seeded from the event log (no empty cards).
- /hub is now City at a glance: a live three.js Condense core (stage rings lit by pipeline.metrics, real-record particles) beside live app tiles with tickers and sparklines, the clone ecosystem and the experiences.
- ⌘K command palette (apps, clones, experiences, deliveries, vans, Scenario Lab triggers); /ops?trip= deep link selects and flies to the delivery.
- ?demo=1 recording mode: 8-beat guided tour with captions, beat indicator, idle cursor hiding, keys → ← T R.
- pulse-city, the second Condense transform: tide+rain flood risk (live Open-Meteo Marine tide), Cargo Shield, heat & air, duty hours; 9 tests; runs in-process until deployed ([features/pulse-city.md](features/pulse-city.md)).
- Map markers: hover/selection no longer moves vans (scale lives on an inner element; MapLibre owns the anchor transform); stopped vans keep their heading; shortest-turn rotation; bearings only from > 12 m moves.
- P1-4 Charger Truth Layer in the transform (stage D): `charger.observed` → reliability, ghost and derated per station; ghost excluded (`CHARGER_TRUSTED`), derated planned at delivered kW; `charger.truth` output; Lab kill/derate; Energy + VoltGrid Uptime SLA; 3 tests ([features/charger-truth.md](features/charger-truth.md)).
- Clones: header tabs, live facts strip, full-width content, sticky inbox, one-click scenario trigger in every empty state; real secondary tabs (Penalties/Payouts, Parts/Warranty, Fleet policy, Help).
- /command: tabs grouped into Live · Plans · Automation · Pipeline with in-group sub-views.
- Condense: repo made public (history scanned clean); fleetpulse-processor created, built (vendored confluent-kafka wheel; PyPI unreachable from Condense), published v1.0.2 and deployed; consumption not yet confirmed. Runbook: [condense-deploy.md](condense-deploy.md).
- 22:05 IST: pulse-city v1.0.0 deployed in Condense as the second custom transform; group outliers_pulse-city-v1 STABLE, pipeline.metrics runtime=condense; a Lab GPS spoof produced security.alert from Condense. Both transforms now run in Condense.
- 22:30 IST: Kafka efficiency pass: batch coalescing + change suppression in the transform (S1: −80 % trip states, −78 % bytes, 2.6× less CPU), app-state group commits offsets for true lag.
- 22:55 IST: processor v1.0.3 live in Condense with 250m CPU: 0.33 state outputs per input (was 2.85), lag drains to 0 (was 400–490). Simulator loop made resilient (skip failing events, health watchdog).
- 23:30 IST: prebuilt Condense Data Simulator (Telematics) deployed as input connector probe-telematics → raw.vehicle.v1; processor v1.0.4 adapts and geofences it (3 of 10 connectors). README judge start-here + built-vs-planned.
- 00:20 IST Sun: First-Attempt Guard (stage E + PulseChat pre-arrival + Insights) and Domino View (knock-on cost per option, tie-break in ranking) built with tests (51 passing).
- Sun 29 Nov, glass-cockpit round: whole UI rebuilt as an instrument panel (Barlow + B612, EICAS colour roles, graduated
  scales, PBR Condense core, physically lit landing city with a live risk instrument); DESIGN.md documents it.
- Two new Condense custom transforms, code-ready with tests: fleetpulse-quality (dead-letter scorecards, schema drift)
  and fleetpulse-notary (Merkle-sealed checkpoints, verified server-side and in the browser). Every transform now ships
  `topology.json` and accepts `INPUT_TOPICS`; `docs/CONDENSE-PIPELINE-GUIDE.md` walks a teammate through wiring the canvas.
- New views: /flow pipeline canvas (export PNG), /quality, /notary (tamper drill). Maps gained Night / Satellite / Day,
  3D, van glyphs that glide, hover cards; realistic vehicle twin; Insights rebuilt (Sankey, risk scatter, factor heatmap);
  Yard rebuilt as a one-screen board (dock plan, Gantt, heat strip).
- Assistant: offline intent engine (semantic + lexical + fuzzy, 28 intents, Hinglish) with confidence, deep links and
  follow-ups; 25 of 25 on unseen paraphrases.
- Fixes: route changes never rendered without a refresh (live store starved React transitions); Command inbox crashed
  on vehicles with fewer than 4 vibration samples; malformed GPS crashed pulse-city before stage B could dead-letter it.
- Impact Scorecard: every approved decision records its outcome vs "continue and wait" in the ledger; /api/impact + Insights strip ([features/impact-scorecard.md](features/impact-scorecard.md)).
- Golden-Hour crash response (pulse-city), Agent War Room (/warroom), Impact strip on Command, make demo + scripts/smoke.sh, docs/WRITEUP.md.
- Sun 29 Nov: Dashcam Vision (`vehicle.vision` labels, JUSTIFIED_BY_VISION brakes excluded from S and the fair score, Safety chip) and Charge Exchange (need-ranked port matching in the processor, `exchange.fill` on workflow.v1, measured vs FCFS, /exchange). 84 tests. README, feature pages and runbook updated. Condense redeploys of processor and pulse-city pending.
- Sun 29 Nov: Condense connector manifest (`condense/connectors.json`, 8 planned + 1 optional of 10) with `make condense-check`; open-meteo-feed and partner-gateway send `pipeline.metrics` heartbeats and appear live on /flow with a Connectors KPI; `/api/pipeline/connectors`; 89 tests.
- 18:25 IST Sun: open-meteo-feed (Input Connector, 1.0.2) and partner-gateway (Output Connector, 1.0.0) deployed in Condense; all 5 consumer groups STABLE with a Condense member; manifest records 9/10 nodes incl. 2 old ones to delete.
- 18:45 IST Sun: deleted the 2 superseded Condense nodes (7/10, 0 errors); edge connectors hardened (reconnect backoff, idempotent lz4, safe produce) and rolled to open-meteo-feed 1.0.3 / partner-gateway 1.0.1; found that custom-app variables cannot carry topic direction, so the Condense canvas cannot draw custom edges (documented; /flow draws them).
- 18:55 IST Sun: fleet-sim-2 (second Telematics Data Simulator, 3000 ms) deployed; Condense now 8/10 nodes, all Running, 0 errors.
