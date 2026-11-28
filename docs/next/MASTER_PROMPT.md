# MASTER PROMPT: FleetPulse v2 "One stream, a whole city"

> **Planning document.** Written during the build to decide what to make. Not everything here was built: see the README section *Built vs planned* for what actually runs.


> Paste everything below the line into Claude Code (or Cursor/Codex) opened at the repo root (`~/condense`).
> These files must be in the repo first (they already are, in `docs/next/`): `IDEATION.md` (what and why), `UI-UX-SPEC.md` (how it looks and behaves), and this prompt.
> For parallel work, use the **Workstream prompts** in Part C, one per agent/teammate, each in its own git worktree or branch.

---

## PART A: Context you must load before writing any code

You are the lead engineer on **FleetPulse**, our Configure 2026 entry (Condense × Bosch MPS online mobility hackathon). **Submission closes Sun 29 Nov 2026, 11:59 PM IST. Feature freeze is Sun 17:00 IST.** Every change must be demo-able and committed in small, honest commits (rules §08: real commit history, no faked timestamps).

Read these first, in order, and summarise them back in ≤15 bullets before you start:
1. `README.md`, `PRODUCT.md`, `docs/architecture.md`, `docs/platform-vision.md`, `docs/decisions/*.md`
2. `docs/next/IDEATION.md` (the v2 plan: problems, packs, clones, Condense strategy) and `docs/next/UI-UX-SPEC.md` (the design spec: tokens, components, wireframes, acceptance checklist; it overrides older design notes for v2 surfaces)
3. `condense/fleetpulse-processor/fleetpulse_processor/engine.py`, `contracts.py`, `validate.py`, `hazard.py`
4. `backend/app/kafka_bridge.py`, `backend/app/projector.py`, `backend/app/hub.py`, `backend/app/integrations/sandbox.py`, `backend/app/automation/engine.py`
5. `landing/src/apps/Shell.tsx`, `MapView.tsx`, `api.ts`, `theme.css`, `pages/Ops.tsx`, `pages/Command.tsx`, `pages/Hub.tsx`
6. `.impeccable/surfaces/persona-apps.md` (the design direction contract; obey it)

### What FleetPulse is today (don't rebuild it)
Generator → Condense-managed Kafka (`outliers_` prefix, 9 topics: `raw.vehicle|ops|infra|context`, `state`, `alerts`, `workflow`, `ml`, `rejected`) → **Condense custom transform `fleetpulse-processor`** (stages A–F: ingest, validate, enrich, window/correlate, risk/constraints, route) → FastAPI projector + WebSocket → React/Vite/MapLibre persona apps (`/hub /command /ops /driver /track /fleet /yard /energy /safety /city /insights`) + 3D landing. Risk = `100×(0.35D+0.20H+0.15E+0.10C+0.10L+0.10S)`. Human-in-the-loop, risk-tiered automation, hash-chained ledger, Claude copilot with an offline fallback. Canonical scenario: **DL-17 on EV-07, promised 10:40, recovered by an EV-02 handoff.**

### Hard rules (violating any one = stop and ask)
- **Condense must stay the brain.** All detection, correlation, scoring and matching for new packs goes in Condense transforms (`condense/…`), never in the FastAPI backend. The backend only consumes, projects, serves and records commands. Never fake a Condense connection (rules §08).
- **Topic budget: no new Kafka topics.** We are at 9 (limit 10, keep 1 spare). New packs use new `event_type` values inside existing topics: `partner.*`, `exchange.*`, `emergency.*`, `security.*`, `welfare.*`, `pipeline.metrics`.
- **Connector budget: ≤ 10 deployed in the Condense workspace.** Keep a table in README; current plan ≤ 5.
- **Consumer groups** are prefixed: `outliers_<app>-v1` (e.g. `outliers_clone-voltgrid-v1`).
- **Sandbox only.** Synthetic data; never control real vehicles or infrastructure; every consequential action needs `requires_human_review=true`; respect ADR-006 tiers.
- **Clones use fictional brands.** Never use real company names, logos, colours or trade dress (no Zerodha, WhatsApp, Tata Power, Acko, NIC, BMC look-alikes). README says "modelled on <category>". Each clone shows a small `SANDBOX · synthetic` ribbon.
- **No photographs or raster images in product UI** (PRODUCT.md). Maps, data and drawn components only.
- **Honesty.** Simulated = labelled simulated. Metrics say "measured on the simulator". Failover must be labelled, never hidden.
- **Don't break the canonical DL-17 scenario or the tests.** Run `.venv/bin/pytest -q tests` and `npm --prefix landing run build` before every commit.
- **Secrets** only from `.env` (git-ignored). Never print, log, commit or send them to any AI tool.
- Keep the landing page as it is (user decision), except bug fixes.

---

## PART B: The work, in priority order

Work top-down. Each item has acceptance criteria; an item isn't done until they pass and you've committed. After each item, append one line to `docs/build-log.md`.

### P0-1 · Condense is visibly live (30% of the score)
1. Diagnose why the header pill shows **"Kafka · local failover"**. Make `FP_MODE=kafka` work end to end against the Condense workspace: generator → `raw.*` → deployed transform → `state/alerts/workflow` → projector. Keep auto-failover, but the pill must show one of three states: `Condense · live` (outputs consumed in the last 10 s), `Condense · degraded`, or `Local failover (shared cluster unreachable)`.
2. The transform emits `event_type: pipeline.metrics` into `state.v1` every 5 s: counts in/out per stage A–F, rejected count by reason, p50/p95 processing ms per stage, and the transform version + config_version.
3. The backend exposes `GET /api/pipeline/live`: latest metrics + per-topic end offsets + consumer-group lag for our groups (use the confluent-kafka AdminClient, read-only).
- ✅ With the transform running in Condense, the pill reads `Condense · live` and `/api/pipeline/live` shows non-zero stage counts that come from the transform.

### P0-2 · Fix the broken visuals (screenshots showed these; see UI-UX-SPEC §1)
0. First build the shared components from UI-UX-SPEC §3 (`GlassPanel`, `KpiTicker`, `RiskBadge`, `FactorBars`, `EvidenceChip`, `CondenseTag`, `StateRibbon`, `Beam`, `Toast`) and add the new tokens (`--condense`, the topic colours, glass/elevation). Every later item uses them.
1. `/ops` and `/command`: the map renders as a **black void**. Use the same basemap that works on `/city` and `/energy`, keeping the dark palette but showing land, water, roads and labels.
2. Map markers overflow onto side panels on `/ops` and `/command`. Clip markers to the map container and fix the z-index stack (drawers/lists above map).
3. `/track` at 375 px: no horizontal scroll; the DL tab strip scrolls inside itself; the hero text wraps; the map shows tiles and a privacy circle (not exact position).
4. `/driver`: the top 60 % shows the route line, the van arrow (heading-rotated) and the next stop; the camera follows the van.
5. `/insights`: no empty "Collecting live points…" cards. Seed series from `event_log` on load, with a skeleton for at most 2 s.
- ✅ Screenshot every route at 1440×900 and 375×812. Nothing is empty, black, clipped or overflowing.

### P0-3 · City Twin 3D (replaces flat maps on /ops, /command, /city)
Add `deck.gl` (`@deck.gl/core @deck.gl/layers @deck.gl/geo-layers @deck.gl/mapbox`) via `MapboxOverlay` on the MapLibre map, as a shared `CityTwin` component:
- `TripsLayer`: comet trails per van, coloured by risk band (mint/amber/red from theme tokens), fading 90 s tail.
- `H3HexagonLayer` or `HexagonLayer`: extruded live risk density; toggle in the legend.
- `ColumnLayer` for chargers (height = queue length, colour = availability); pulsing polygons for crowd-sensed flood cells; a moving beam for the emergency corridor (P1-2).
- Camera: pitch 45°, slow orbit in `?demo=1`; fly-to on trip select (existing signature interaction).
- "Rewind the city" scrubber (last 30 min) driven from `event_log`, labelled "replay (Kafka offsets → event log)".
- ✅ 60 fps on a MacBook Air with 41 vans; layer toggles work; no regressions in selection/drawer.

### P0-4 · Clone ecosystem ("Sandbox City"), our Zerodha-clone idea at city scale
Create `landing/src/clones/` with a shared `CloneShell` (own light brand palette per clone, `SANDBOX · synthetic` ribbon, a "consumer group: outliers_clone-x-v1 · lag N" footer, and an event inbox), plus backend support:
- **Backend:** extend `backend/app/integrations/sandbox.py` so each clone has (a) a Kafka consumer group reading only the event types it cares about, (b) its own small SQL table/state, (c) REST + WS endpoints under `/api/clones/<name>/…`, and (d) actions that **produce back into `raw.ops.v1`** as `partner.<name>.<verb>` events, so responses pass through Condense again (closed loop). Idempotent `request_id` on every action.
- **Transform:** stage B validates `partner.*` events; stage E applies them (e.g. CPO slot confirmed → energy option feasible; dealer slot booked → vehicle unavailable from T; claim opened → ledger).
- Build these clones (routes `/c/<name>`), each 150–250 lines, each with one **signature interaction**:

| Route | Fictional brand | Category | Signature interaction |
|---|---|---|---|
| `/c/voltgrid` | VoltGrid | OCPI-style CPO console | Station grid with live port states; incoming reservation from FleetPulse → Accept/Reject → FleetPulse option updates |
| `/c/servicebay` | ServiceBay | OEM dealer workshop | Kanban of bays; predicted-failure job auto-arrives with DTC + duty cycle; "Book slot" / "Send mobile van" |
| `/c/shieldsure` | ShieldSure | Insurer claims desk | FNOL card auto-built from impact event + speed trace + consistency (fraud) score; Open claim |
| `/c/quickkart` | QuickKart Merchant | Shipper SLA console | Per-order SLA clock; penalty auto-waived when the evidence pack attributes delay to road/site |
| `/c/pulsechat` | PulseChat | Customer messaging (chat UI, *not* WhatsApp styling) | Proactive "running 16 min late" message with quick replies: keep / reschedule / safe-drop / green slot |
| `/c/wardroom` | Ward War-Room | Municipal control room | Crowd-sensed flood/pothole cells (anonymised) → Acknowledge / Close road → closure flows back to routing |
| `/c/lifeline` (P1) | Lifeline 108 | Ambulance dispatch | Open corridor → FleetPulse vans inside get yield/hold advisories |
| `/c/eway` (P2) | eWay Sandbox | GST e-way bill desk | Handoff → Part-B vehicle update appears and is "filed" (sandbox) |

- ✅ Running the DL-17 scenario makes at least 5 clones receive their event within 3 s, and an action in any clone changes FleetPulse state via Condense (visible in the ledger + X-Ray).

### P0-5 · Ecosystem Theatre `/theatre` (the video money shot)
Full-screen grid: City Twin in the centre, clones around it (live, scaled iframes or embedded components), animated SVG beams between the centre "Condense" node and each tile, coloured by topic, firing when that clone's consumer group receives a record. A top button **"Trigger: EV-07 overheats on SEG-12"** uses the Scenario Lab. The bottom timeline ribbon shows events with topic, offset and per-party latency ("Insurer notified +1.8 s"). The "Auto-play story" mode runs the canonical scenario with captions.
- ✅ One click shows the whole cascade within 10 s, and it looks good at 1920×1080 for screen recording.

### P0-6 · Pipeline X-Ray `/xray`
An animated diagram of the real pipeline: input topics → transform(s) with stages A–F as panels → output topics → consumer groups (persona apps + clones). One particle per real event (sampled if >50/s); rejected events turn red and fall into `rejected.v1`. Click a particle to see raw JSON vs enriched output (`parent_event_ids`, `config_version`, stage timings), and to jump to the trip. Gauges: throughput per topic, lag per group, p95 per stage. All data from `/api/pipeline/live` + the WS stream.
- ✅ Numbers match the Condense UI within a few seconds; a malformed generator sample visibly goes to dead-letter.

### P1-1 · Second Condense transform `pulse-city` (+ deploy it)
New folder `condense/pulse-city/` (same transport-agnostic pattern as ADR-002, pure `handle()` + Kafka runner + Dockerfile + tests), consuming `raw.vehicle`, `raw.context`, `raw.ops`, `state`; producing into `alerts`/`workflow`/`state` with new event types:
1. **Cargo Shield** (`security.*`): GPS physics checks (implied speed > 150 km/h, jump > 2 km in < 10 s, frozen coordinates while speed > 0), door-open outside the delivery geofence, energy/fuel drop while stationary, unplanned stop 22:00–05:00. Output a security alert with evidence → ShieldSure.
2. **Emergency Green Corridor** (`emergency.*`): a simulated ambulance from the generator; corridor = route polygon 600 m ahead; vans inside get `yield/hold` advisories; FleetPulse routing avoids the corridor; metric = seconds saved (simulated).
3. **Duty-Hour Guard** (`welfare.duty`): continuous-driving minutes, night minutes and harsh-event density per driver-shift → break advisory; emit a constraint that the main transform's stage E respects ("rejected: exceeds duty limit"). Wording: "review / break suggested", never a medical claim.
4. **Heat & Air exposure** (`welfare.heat`): Open-Meteo apparent temperature + AQI (already in `raw.context`) × minutes outside the cab → cool-down suggestion at the nearest hub/charger.
- ✅ Unit tests for every rule; deployed as a second custom transform in the Condense workspace; README connector table updated.

### P1-2 · Charge Exchange `/exchange` (trading terminal for charging slots; our Zerodha skill)
- **Matching inside Condense:** add an order-book matcher, either in `pulse-city` or as a third tiny transform `pulse-exchange` if the connector budget allows. Orders come in as `exchange.order` (raw.ops), fills go out as `exchange.fill` (workflow), and VoltGrid reflects the fills.
- Vans auto-bid from predicted arrival SoC, reserve gap and deadline slack (urgent = higher bid). Price = base tariff × time-of-day × queue pressure. Preference for slow/cool slots when slack allows (battery health; see IDEATION §2b).
- **UI (original design, no broker look-alike):** watchlist of stations with last price and Δ; market depth (bids/asks); 15-min candlesticks of slot price; order ticket; my orders/fills; a "Spare capacity" second market tab (empty return vans ↔ pickup requests) if time allows.
- ✅ Simulator comparison vs first-come-first-served (peak queue minutes, deliveries late) shown on the page, labelled "simulated".

### P1-3 · Agent War Room `/warroom`
Five role agents (Dispatch, Energy, Yard, Customer, Insurer) discuss the selected at-risk trip. Each turn is a `workflow.v1` event (`agent.turn`) citing evidence IDs. It ends with one proposal card + **Approve** (goes through the existing action loop). Use the existing Claude tool-runner (`backend/app/ai/`), read-only tools only, with a deterministic offline script fallback labelled "offline planner". UI: avatars, typing indicators, objection highlights, evidence chips that open X-Ray.
- ✅ Works without an API key (offline) and with one; agents can never execute actions.

### P1-4 · Charger Truth Layer (charger reliability from the fleet itself)
Public chargers are often non-functional (see IDEATION §2c). Every van arriving at a charger emits `charger.observed` (raw.infra): `session_started`, `kw_delivered` vs `kw_rated`, `wait_min`, `failed_reason`. Main transform stage D: a rolling 24 h window per station → `reliability_score` (0–100), `ghost_charger` flag (listed but never delivers), and `derated` flag (kW < 50 % of rated). Stage E's energy options and the Exchange **exclude ghost chargers and penalise derated ones**, with a reason code. UI: the station pillar colour = reliability; VoltGrid shows an "uptime SLA" tab; the Energy page lists "chargers you can trust right now".
- ✅ Injecting a dead charger in the Scenario Lab flips its score within 3 observations, and DL-17's charging option moves to another station with reason `CHARGER_UNRELIABLE`.

### P1-5 · Golden-Hour Crash Response
`pulse-city` detects a probable impact: longitudinal/lateral accel spike (> 4 g synthetic), airbag/CAN crash flag, speed → 0 within 2 s, no motion afterwards. It emits `emergency.incident` (severity, location, vehicle class, time) → the Lifeline clone auto-creates a dispatch ticket → a green corridor opens from the nearest synthetic ambulance base → nearby FleetPulse vans get yield advisories → ShieldSure receives an FNOL with the sealed telemetry window. The Theatre shows the golden-hour clock (target: on scene in ≤10 min, hospital in ≤60 min).
- ✅ The scenario button "Crash on SEG-07" drives the whole chain; every step is in the ledger; all wording says simulated.

### P1-7 · Dashcam Vision + Drive Mode (see IDEATION §2d, UI-UX-SPEC §5.9a/§5.9b)
1. **Generator:** emits synthetic `vehicle.vision` events (`cut_in`, `pedestrian`, `two_wheeler_swerve`, `forward_collision_risk` with `ttc_s`, `following_distance_s`, `lane_departure`, `pothole`, `waterlogging`, `blocked_lane`, `red_light_other`, `wrong_side_other`, `impact`), each with `confidence`, a `bbox`, `actor_type` and a `clip_ref` (a pointer string only), plus `driver.attention` (`phone_in_hand`, `eyes_off_road_s`): **labels only, no images, no biometrics**. All go into `raw.vehicle.v1` (no new topic). Seed DL-17's scenario with one cut-in + harsh brake at 10:03 and one pothole cluster on SEG-12.
2. **Condense (`pulse-city` or main transform stage D):**
   - **Justified brake:** a harsh brake within ±2 s of `cut_in|pedestrian|two_wheeler_swerve` is marked `justified=true`, and the fair score excludes it (reason code `JUSTIFIED_BY_VISION`).
   - **Following-distance / TTC coaching** feature per driver-shift.
   - **Attention while moving:** `phone_in_hand` or `eyes_off_road_s > 2` while speed > 5 km/h → `welfare.attention` advisory (post-trip coaching, never a live penalty).
   - **Vision crowd-sensing:** ≥ 2 vans reporting a pothole/waterlogging/blocked lane on the same segment in 10 min → city hazard cell (merges with the existing monsoon hazard logic).
   - **Impact:** seal a ±10 s evidence window (events + `clip_ref`) in the ledger → feeds P1-5's crash chain and ShieldSure.
3. **UI:**
   - A **Dashcam Moment** three.js reconstruction component (UI-UX-SPEC §5.9b), used on `/safety`, in ShieldSure and in Theatre.
   - **Drive Mode** in `/driver` (UI-UX-SPEC §5.9a): auto-lock above 5 km/h; voice-first TTS (EN/HI/MR via the existing `speech.ts`) and voice commands; dispatcher items queued until stopped, except safety-critical audio; a "Safe moments" card after stops.
   - `/safety` gets a "Vision events" lane and fair-score explanations that cite justified brakes.
- ✅ In the DL-17 run, the 10:03 harsh brake shows as justified with a reconstruction. The pothole cluster appears in Ward War-Room. The driver app in moving mode shows only the glance card, and the handoff request appears only once speed = 0.
- Wording everywhere: "simulated", "advisory", "coaching". Never "diagnosis", "violation proven" or "control".

### P1-6 · First-Attempt Guard (failed delivery / RTO)
Stage E of the main transform adds `p_fail_attempt` (window slip, customer ack status, COD flag, safe-drop allowed) and a reason code. When high, PulseChat offers reschedule/safe-drop *before* arrival; Insights adds "failed attempts avoided (simulated)".

### P2 (only if P0+P1 are done, in this order)
1. **Battery Passport** (FleetFin clone): SoH trend, fast-charge ratio, deep discharges, thermal events → residual-value band + lender risk flag, ledger-sealed (extends the battery certificate).
2. **Tyre & Load Guard**: new `vehicle.tpms` (pressure/temperature per wheel) and `load.manifest` events; stage D detects pressure-drift and heat → blowout-risk alert; declared load vs payload limit + energy-per-km anomaly → overload risk before dispatch.
3. **Uptime Rescue**: a mobile service-van option beside tow/handoff (ServiceBay lane).
4. **Claim Truth + UBI** in ShieldSure: claim consistency check (claimed time/place vs sealed GPS trace) and a context-fair UBI tier.
5. **Cold-Chain Guardian** (ColdTrace clone), **Disruption Forecast** (+30/+60 min City Twin slider), **eWay Sandbox** clone.

### P0-7 · Hub, navigation and demo polish (do this Sunday morning; follow UI-UX-SPEC §5.1, §6, §7)
- Replace the `/hub` list with a **"City at a glance" launcher**: a live mini City Twin on the left, plus persona tiles with live micro-visuals (sparkline / count ticker / mini-map). Sections: Run the operation · In the field · **The ecosystem (clones)** · **Experiences: Theatre, X-Ray, War Room, Exchange**.
- **⌘K command palette**: jump to trip / van / clone / experience / scenario trigger.
- `?demo=1` cinematic mode on every experience: auto camera, captions, no cursor clutter, deterministic seed.
- Rolling numbers and animated bars (framer-motion is installed). Optional sound, off by default.
- ✅ A first-time viewer understands each screen in 5 s without narration.

### P0-8 · Submission package (Sun 13:00–17:00)
- README top: one-paragraph pitch, the **8-domain coverage matrix** (rulebook §03 domains × packs), a GIF per experience, quick start, `FP_MODE=kafka` instructions, judge access to the Condense pipeline (no secrets), connector table (≤10), topic table (9 of 10), the reproduce-the-demo section, and a limitations section.
- `docs/architecture.md` v2 diagram: sources → Kafka → `fleetpulse-processor` + `pulse-city` (+`pulse-exchange`) → output topics → backend/projector → persona apps + clones → external services (Open-Meteo, OSRM, OSM, Claude). Export a PNG for the submission form.
- Write-up (`docs/WRITEUP.md`): problem, solution, Condense use, stack, challenges, limitations, next steps (rules §10 item 08).
- Update `docs/ai-disclosure.md` and the README disclosures with the new work.
- Pre-submit checks: `git log -p | grep -iE "password|secret|api_key"` is clean; LICENSE is MIT; the repo opens in a private window; the commit SHA is recorded.

---

## PART C: Workstream prompts (for parallel agents/teammates)

Give each agent Part A plus one of these. Each works on its own branch; merge to `main` at least every 3 hours; resolve conflicts in `Shell.tsx`/routes carefully.

**Agent 1 (Pipeline & Condense):** "Do P0-1, then P1-1, then the matcher half of P1-2, then P1-4 (Charger Truth Layer), P1-5's detection half (crash → incident), P1-7 steps 1–2 (vision events + fusion in Condense), and P1-6's stage-E changes. You own `condense/`, `generator/`, `backend/app/kafka_bridge.py`, `projector.py`, `/api/pipeline/live`. Every rule gets a unit test. Deploy each transform to the Condense workspace and record the deployment steps in `condense/*/README.md`. Never add a topic."

**Agent 2 (Visual core):** "Implement UI-UX-SPEC.md. Do P0-2, then P0-3 (CityTwin), then P0-6 (X-Ray), then P1-7 step 3 (Dashcam Moment reconstruction + driver Drive Mode), then the hub/⌘K/demo mode of P0-7. You own `landing/src/apps/` (except clones) and `theme.css`. Follow `.impeccable/surfaces/persona-apps.md`. Screenshot every changed route at 1440×900 and 375×812 before each commit."

**Agent 3 (Ecosystem & story):** "Do P0-4 (clones: backend consumer groups + routes), then P0-5 (Theatre), then the UI half of P1-2 (Exchange terminal), then the Lifeline/ShieldSure half of P1-5, then P1-3 (War Room), then P0-8. You own `landing/src/clones/`, `backend/app/integrations/`, `/theatre`, `/exchange`, `/warroom`, README/docs. Fictional brands only."

---

## PART D: Working style
- Start by printing a plan with time estimates and the files you'll touch, then go.
- Small vertical slices: make it work end to end ugly, then make it beautiful.
- After each item: run tests + build, take screenshots, run the UI-UX-SPEC §8 checklist on every screen you touched, commit with a clear message, and append to `docs/build-log.md`.
- If something in Condense behaves differently from these assumptions (state, connectors, utilities), **stop, document what you found in `docs/decisions/012-*.md`, and choose the supported alternative.** Never move the core logic out of Condense to make it work.
- If you're about to exceed a budget (topics, connectors, time), stop and ask.
- At Sun 17:00 IST stop features. Only fixes, docs and recording support after that.
