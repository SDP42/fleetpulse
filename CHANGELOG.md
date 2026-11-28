# Changelog

All notable changes. Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased] - 29 Nov 2026 (branch `feat/glass-cockpit-condense`)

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
