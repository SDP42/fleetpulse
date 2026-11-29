# Changelog

All notable changes. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.0.0] - 29 Nov 2026 (submission)

### Added
- Submission package: 25-page designed report (`docs/submission/FleetPulse-Submission.pdf`, built from `report.html` by
  `build_pdf.mjs` with live prototype screens and the app's own 3D components) and the 4:58 demo video (`video/`:
  neural voiceover, live Playwright clips with real clicks, captions, crossfades, ducked music), attached to release v1.0.0
  and published on YouTube (https://youtu.be/FaheiiMyM7Y) with a 1280x720 thumbnail (`video/thumbnail/`).
- Condense: `open-meteo-feed` (custom input connector) and `partner-gateway` (custom output connector) deployed; second
  Data Simulator `fleet-sim-2`; 8 of 10 connectors running, 0 errors.
- `condense/connectors.json` and `make condense-check`: the 10-connector budget enforced in tests.
- `pipeline.metrics` heartbeats from the edge connectors; Connectors KPI on `/flow`; `GET /api/pipeline/connectors`.
- Architecture diagram (`docs/images/architecture.png`) and Condense console screenshots.

### Changed
- Edge connectors hardened for the shared cluster (rules §07): bounded reconnect backoff, idempotent lz4 producers,
  safe produce on a full queue.
- README rewritten for submission: rulebook §10 checklist, Condense proof, rules compliance, team and declarations.

### Removed
- Superseded Condense nodes `fleetpulse-processor` and `pulse-city` (replaced by the `-v2` nodes).

## [Unreleased] - 29 Nov 2026 (branches `feat/pipeline-canvas-v2`, `feat/xray-v2`, `feat/quality-v2`)

### Changed
- `/quality` rebuilt: instrument strip, health history with drift markers, a sources × error-code matrix covering every
  input type (clean ones too), a "Prove the path" test that ticks each malformed record as it is caught, and drift /
  data-contract tabs. The contract is read from the processor's own validation rules.
- `/xray` rebuilt around the inside of `fleetpulse-processor`: a stage funnel whose thickness is the records each stage
  passes on (growth at D, suppression at E, dead-letter chute at B), per-stage rate, ratio and p95, a live record tape
  with outcome tags, a log-scale stage latency chart, output shares and consumer-group lag, and live header readouts.
  The page fits one screen; the tape keeps filling while the tab is in the background.
- `/flow` pipeline canvas rebuilt: layout in real screen pixels that fills the canvas, records drawn as moving dots at
  their measured rate, partner consumer groups grouped into one node, stage strip on the processor, live header
  readouts (ingest, emitted, noise suppressed, dead-letter), throughput history with event lanes, compact inspector,
  and four guided "Follow a record" traces (deep link `/flow?trace=risk|partner|quality|flood`).
- `GET /api/pipeline/topology` now returns `rates` (current per-topic and per-partner rates plus three minutes of
  history), sampled every 2 s by the ops ticker, so the canvas is live the moment it opens.

### Fixed
- A malformed GPS record crashed the in-process pulse-city (missing `invalid` counter), and because pulse-city ran first
  the record never reached the processor, so it was lost instead of dead-lettered. The counter exists now, and a
  pulse-city failure can no longer stop the processor from seeing a record. (Found by the new `/quality` path test.)
- `/flow` showed 0.0/s on every topic until the browser had diffed two polls, and fit to a stale canvas size.

## [0.2.0] - 29 Nov 2026 (merged from `feat/glass-cockpit-condense`)

### Added
- Glass-cockpit design system across the landing page and every app ([DESIGN.md](DESIGN.md)): Barlow + B612, EICAS
  colour roles, graduated scales, arc gauges, odometer readouts (React Bits CountUp), machined 3D Condense core,
  physically lit landing city, live highest-risk instrument in the landing hero.
- `fleetpulse-quality` Condense transform: per-source data-quality scorecards and schema-drift alerts.
- `fleetpulse-notary` Condense transform: Merkle-sealed, hash-chained checkpoints over alert and workflow records.
- `/flow` pipeline canvas (pan, zoom, inspector, PNG export), `/quality`, `/notary` (WebCrypto recompute, tamper drill).
- `topology.json` and `INPUT_TOPICS` on every transform; [Condense pipeline guide](docs/CONDENSE-PIPELINE-GUIDE.md).
- Maps: Night / Satellite / Day basemaps, 3D toggle, sky, scale, fullscreen, top-down van glyphs that glide, hover cards.
- Realistic 3D vehicle twin with x-ray components.
- Insights: Sankey, risk landscape scatter, factor heatmap, automation donut, hub bullet charts.
- Yard: one-screen board with dock plan, Gantt and heat strip.
- Assistant intent engine: semantic + lexical + fuzzy matching, 28 intents, Hinglish, confidence, deep links, follow-ups.
- Repository health: CI, contributing guide, code of conduct, security policy, issue and PR templates, citation file.

### Fixed
- Navigating between apps changed the URL but did not render the new page until a refresh.
- Command inbox crashed when a vehicle had fewer than four vibration samples.
- Malformed GPS crashed pulse-city before stage B could dead-letter it.
- A missing WebGL context blanked the whole landing page.

## 28 Nov 2026
- Stream transform A to F, pulse-city, partner sandboxes, Theatre, X-Ray, City Twin, persona apps, copilot, audit ledger,
  ML second opinion; both transforms deployed in Condense. See [docs/build-log.md](docs/build-log.md).
