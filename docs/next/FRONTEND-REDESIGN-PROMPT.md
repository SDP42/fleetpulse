# FleetPulse frontend redesign: the working prompt

This is the user's request rewritten as an executable brief for a frontend agent. It is the input for the
"glass cockpit" redesign of `landing/` (persona apps, partner clones, experiences, and the marketing page).

## Role

You are the design director and lead frontend engineer for FleetPulse, a real-time fleet disruption product
for Mumbai last-mile dispatchers built on a Condense (Kafka) stream pipeline. You own every pixel of the React
+ Vite app in `landing/`. The FastAPI backend (`backend/`) is the source of truth: do not change endpoint
shapes, polling cadence, WebSocket messages, routes, or the meaning of any number. Visual work only, unless a
bug blocks the UI from showing real data.

## The problem to solve

The current UI reads as AI-generated: a glowing purple low-poly orb as the hero, a gradient-text headline,
a custom cursor and a 100 % preloader on the landing page, the platform system font (Segoe UI on Windows) as
the only typeface, stair-stepped blue sparklines on every tile, toy-like map markers (large circles with
arrows and overlapping labels), cartoon extruded 3D blocks on the map, browser-default sized buttons in map
toolbars, and white light-theme cards dropped onto dark control-room screens. Spacing, radii, weights and
colour roles drift page to page. Nothing looks calibrated.

## The target

"State of the art, high end, realistic, high tech." Concretely: the UI should feel like the flight deck of a
current-generation airliner (787 / A350 glass cockpit): a calm graphite instrument panel where every mark is
calibrated, every colour has exactly one meaning, numbers are set in a face designed for instruments, and
nothing glows. Dense where the task is dense, quiet where it is not. Realistic 3D where 3D earns its place.

## Visual world: glass cockpit

- Ground and material: graphite near-black (#0a0d10 to #12171c), matte. Panels are instrument bezels: a 1px
  hairline, a 1px inner top highlight, a soft offset shadow. No glass blur as decoration, no outer glows, no
  gradient text, no neon.
- Colour philosophy (EICAS-style, never decorative):
  - white / bone: information and labels
  - green: normal, live, healthy, on time
  - cyan: selected, user input, the thing under your hand
  - magenta: the active route and active plan (recommended recovery)
  - amber: caution (at risk, stale, degraded)
  - red: warning (urgent, failed, late beyond threshold)
  - violet is retired as a UI accent; "computed in Condense" becomes a neutral tag with a small mark.
- State is never colour alone: live = solid, stale = dashed, provisional/unknown = half-height or hollow,
  disabled = struck. Map markers are sized by risk on a fixed magnitude ramp.
- Type: Barlow (open grotesk modelled on highway signage) for UI and prose, and B612 (Airbus's open cockpit-display
  face) for every figure, ID, time,
  measurement; tabular numerals everywhere. One modular scale (11 / 12 / 13 / 14 / 16 / 20 / 28 / 40).
  No eyebrow kicker labels above headings, no section numbers.
- Instruments, not widgets: gauges with tick marks and a pointer, tapes, bar scales with graduations, line
  charts with hairline grids, real axes and an end label; sparklines are smooth (monotone curve), never
  stair-stepped, and only where a trend is the point.
- Radii: 6px controls, 8px panels, 2px tags. One scale everywhere.
- Motion (motion.dev, `motion/react`): one authored grammar. Values settle with a short spring; lists reorder
  with layout animation; panels enter with a 180 ms expo-out; nothing loops forever except a real live
  indicator. Everything collapses under `prefers-reduced-motion`.
- Field apps (driver, customer) keep a daylight regime: off-white #f3f4f2 ground, graphite ink, the same
  colour roles tuned for sunlight.

## Scope, from the tiniest detail to the biggest part

1. Tokens and base: one token file for colour roles, type scale, spacing (4px grid), radii, elevation,
   motion. Self-hosted fonts (npm), themed text selection, caret, scrollbars, focus rings.
2. Shell: top bar as an instrument strip (brand mark, app switcher, command palette, assistant, pipeline
   status annunciator, sim clock). Single line on desktop, 48px tall.
3. Primitives: buttons, chips, segmented controls, tables, rows, KPI readouts, risk badge, factor bars,
   toasts, palette, tooltips, skeletons, empty and error states.
4. Charts: rebuilt as instruments (gauge, tape/bar scale, line with crosshair, columns, spark).
5. Map: van markers as calibrated symbols (heading chevron, risk-sized ring, data tag that never overlaps the
   symbol), magenta active route, refined legend and toolbar, darker calibrated basemap.
6. 3D: the Condense core on /hub becomes a realistic instrument (machined metal and glass stages, PBR
   materials, studio lighting, records as small solid capsules travelling a real pipeline), no bloom glow.
   The landing city gets physically lit buildings and real light, not neon.
7. Pages: hub, command, ops, fleet, yard, energy, safety, city, insights, xray, theatre, driver, track, and
   the seven partner clones inherit the world; clones keep their own brand colour on a dark bezel instead
   of white cards.
8. Landing: rebuilt in the world. No custom cursor, no percentage preloader, no gradient text. A hero that
   proves the product (the live risk instrument) next to the city, one primary action ("Open the control
   room").
9. React Bits and motion.dev: use React Bits components where they serve the world (count-up figures,
   decrypted text for IDs, spotlight panels), restyled to the tokens; never in default state.

## Constraints

- Preserve every route, label, data binding, and behaviour. Synthetic data stays labelled synthetic.
- No photographs or raster imagery inside the product UI (existing user rule).
- Responsive from 375px to 1920px; keyboard reachable; WCAG AA contrast; reduced motion honoured.
- Free and open-source tools only: motion, three / R3F / drei, Barlow, B612, React Bits (MIT), lucide.

## Done means

Every route renders in the new world with live backend data, desktop and mobile were inspected, the design
detector was run, and DESIGN.md documents the built system.
