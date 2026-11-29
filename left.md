# What's left (FleetPulse v2)

> **Planning document.** Written during the build to decide what to make. Not everything here was built: see the README section *Built vs planned* for what actually runs.


Status as of Sat 28 Nov 2026 evening IST. Everything below is **not built yet**. Everything else in
`docs/next/MASTER_PROMPT.md` P0 is done, committed and documented (see `docs/build-log.md`).
Feature freeze: Sun 29 Nov 17:00 IST. Submission: Sun 23:59 IST.

## 1. Must do (blocks the 30 % Condense criterion)
- [x] **Deploy both transforms in the Condense workspace.** fleetpulse-processor DONE (live in Condense, runtime=condense, lag 0); pulse-city DONE (v1.0.0 live, group `outliers_pulse-city-v1`, runtime=condense). Runbook and exact next steps: `docs/condense-deploy.md`. Both consumer groups have a Condense member and the header pill reads `Condense · live`.
  - `condense/fleetpulse-processor`: Applications → build from folder → Pipeline → Add custom transform. Set the masked env
    vars `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_USERNAME`, `KAFKA_PASSWORD`, `KAFKA_SECURITY_PROTOCOL`, `KAFKA_SASL_MECHANISM`,
    `TOPIC_PREFIX=outliers_` and `FP_RUNTIME=condense`.
  - `condense/pulse-city`: same steps. Consumer group `outliers_pulse-city-v1`.
  - The processor group already holds ~30k records of lag. Reset its offsets to the latest before starting, or the first
    minutes replay old runs.
  - Check that the header pill turns violet **Condense · live** and that `/api/pipeline/live` shows `runtime: condense`.
  - Needs the Condense MCP signed in (`/mcp`) or the portal by hand.
- [x] Two more custom transforms, code-ready with tests: fleetpulse-quality and fleetpulse-notary (ADR 012).
- [x] Deploy quality, notary, open-meteo-feed, partner-gateway in Condense (all running, verified on Kafka).
- [x] Deleted the old `fleetpulse-processor` and `pulse-city` nodes.
- [x] Canvas lines: not possible for custom apps (no direction-typed variables); documented in README.
- [ ] fleet-sim-2 (form filled, needs password).
- [x] Connector manifest + `make condense-check` (≤10); open-meteo-feed and partner-gateway code-ready with heartbeats and tests.
- [ ] Optional prebuilt utilities (urgent Filter on alerts.v1 using the spare topic). Keep connectors ≤ 10 and update the README table.
- [ ] Record 20–30 s of the Condense UI (pipeline canvas, transform running, topic messages) for the video (rules §10).

## 2. Features not built (priority order from MASTER_PROMPT Part B)
- [x] **P1-4 Charger Truth Layer.** Done — see `docs/features/charger-truth.md`. `charger.observed` events (session_started, kw_delivered vs kw_rated, wait_min,
  failed_reason) on raw.infra; stage D keeps a rolling 24 h `reliability_score`, `ghost_charger` and `derated` flags per
  station; stage E excludes ghost chargers and penalises derated ones with `CHARGER_UNRELIABLE`. The City Twin column
  colour already reads `reliability` (wired in `twin/data.ts`). VoltGrid gets an uptime SLA tab, and Energy gets "chargers
  you can trust". Acceptance: a dead charger injected from the Lab flips within 3 observations, and DL-17's charging
  option moves to the other station.
- [x] **P1-2 Charge Exchange `/exchange`.** (built in the processor; see `docs/features/charge-exchange.md`; candles and order ticket not built) Order-book matcher inside Condense (`exchange.order` on raw.ops →
  `exchange.fill` on workflow), van auto-bids from arrival SoC, reserve gap and slack, price = tariff × time-of-day ×
  queue pressure. UI: watchlist, depth, 15-min candles, order ticket. Simulated comparison against first-come-first-served.
- [x] **P1-3 Agent War Room `/warroom`.** (built) Five role agents (Dispatch, Energy, Yard, Customer, Insurer) send
  `agent.turn` on workflow.v1, citing evidence IDs. Read-only tools via the existing Claude tool-runner, with an offline
  scripted fallback. Ends in one proposal card → Approve goes through the action loop.
- [x] **P1-5 Golden-Hour Crash Response.** (built in pulse-city; redeploy pulse-city in Condense) Impact detection in pulse-city (`emergency.incident`) → Lifeline 108 clone
  (`/c/lifeline`, not built) → green corridor → van yield advisories → ShieldSure FNOL with the sealed window.
- [ ] **P1-1 leftovers in pulse-city:** Emergency Green Corridor (simulated ambulance from the generator, corridor
  polygon, yield/hold advisories, seconds saved). Duty-guard constraint respected by main stage E ("exceeds duty limit").
- [x] **P1-7 Dashcam Vision** (built; see `docs/features/dashcam-vision.md`). Drive Mode and the 3D Dashcam Moment are not built. `vehicle.vision` / `driver.attention` labels from the generator; justified-brake
  fusion (`JUSTIFIED_BY_VISION`); a three.js Dashcam Moment reconstruction on /safety and in ShieldSure; driver Drive Mode
  (moving vs stopped, voice-first, queued items).
- [x] **P1-6 First-Attempt Guard.** (built; counted in the Impact Scorecard) `p_fail_attempt` + reason code in stage E; PulseChat offers reschedule or safe-drop
  before arrival; Insights shows "failed attempts avoided (simulated)".
- [ ] **P2:** Battery Passport (FleetFin clone), Tyre & Load Guard, Uptime Rescue, Claim Truth + UBI, Cold-Chain Guardian,
  Disruption Forecast slider.

## 3. Ideas from research, not started
- `docs/next/IDEATION-2.md`: Rule Studio, Domino View (cascade cost per option), Schema-Drift Quarantine + replay,
  Data Diet share policy, Kill-Switch Proof (`pipeline.checkpoint` hashes).
- `docs/next/VISUAL-RESEARCH.md`: causality arcs van → reacting asset, marching-light approved route, factor-bar ghost
  delta, rain overlay from live rain, event-flow Sankey in X-Ray, radial lag gauges.
- `docs/next/RESEARCH-ADJACENT.md`: gig-rider heat stress, GRAP diesel ban, ambulance corridor with OSM hospitals,
  vaccine cold chain. Recommended `pipeline.snapshot` for state without compaction, and a consumer-group replay demo.

## 4. UI polish still open
- [x] Map van markers: no jumping on hover/select; stable headings.
- [x] Clones: full-width layout, facts strip, real secondary tabs, scenario triggers in empty states.
- [x] `/command` tab row: grouped into Live · Plans · Automation · Pipeline with in-group sub-views.
- [x] Glass-cockpit redesign across every surface (DESIGN.md); maps with basemaps, 3D, van glyphs; Insights and Yard rebuilt.
- [ ] `/ops` drawer: collapsible Why / Options / Evidence sections, sticky Approve, use kit `FactorBars` and `RiskBadge`.
- [ ] `/fleet`: per-row live sparkline; `/energy`: arrival-SoC rings on the map.
- [ ] Evidence chips (→ X-Ray) on every number in the drawers.
- [ ] Lighthouse accessibility ≥ 90 on /hub, /ops, /track (not measured yet).
- [ ] Screenshot every route at 1440×900 and 375×812 and run the UI-UX-SPEC §8 checklist.

## 5. Submission package (Sun 13:00–17:00)
- [ ] `docs/WRITEUP.md`: problem, solution, Condense use, stack, challenges, limitations, next steps (rules §10 item 08).
- [ ] Architecture PNG export of the v2 diagram for the form (the ASCII is in `docs/architecture.md`).
- [ ] A GIF per experience in the README (hub, X-Ray, Theatre, Ops twin).
- [ ] Pre-submit: `git log -p | grep -iE "password|secret|api_key"` is clean; repo public and checked in a private window;
  record the full commit SHA; video ≤ 5:00 recorded from `?demo=1`.
