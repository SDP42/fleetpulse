# Maps, vehicle twin, Insights BI and the Yard board (glass-cockpit round)

## Maps (every map in the product)
- **Basemaps:** Night (OpenFreeMap restyled to a navigation-display palette), **Satellite** (Esri World Imagery, free
  tiles, attribution kept) and Day (OpenFreeMap Liberty), switchable on any map; routes, 3D buildings and the City Twin
  overlay re-attach after every switch.
- **3D toggle** with sky and horizon fog, scale bar, fullscreen, antialiased rendering, max pitch 72°.
- **Vehicles:** top-down van glyphs (state colour on the nose bar) inside a risk ring whose diameter follows R on a fixed
  ramp; they glide between position fixes instead of jumping; a hover card shows speed, trip, risk and state; labels show
  for flagged and selected vans, and for all vans once zoomed in.
- **Routes** are drawn with a dark casing under the role colour (magenta = active route), so they read on any basemap.
- Risk density is flat heat tiles instead of extruded prisms. Code: `landing/src/apps/MapView.tsx`, `twin/useTwin.ts`.

## Vehicle twin (`/fleet`)
An extruded side-profile van body (sloped windscreen, cab, cargo box) with clear-coat paint, glass, livery, lights,
bumpers, mirrors, alloy wheels with tyre sidewalls and arches, a reflective studio floor, contact shadows and
procedural studio light. **X-ray** turns the shell into a cyan wireframe so the live components (battery pack, motor,
engine, radiator, mounts) show through, lit by their telemetry state; picking a component switches X-ray on. Code:
`landing/src/apps/Twin3D.tsx`.

## Insights BI (`/insights`)
Computed from live trip states and the automation log: a **Sankey** of hub → strongest cause → outcome, a **risk
landscape** scatter (minutes vs promise against R, quadrants, size = km left, click to open in Dispatch), a **factor
heatmap** (points each factor adds to R for the riskiest deliveries), an automation **donut**, hub **bullet charts**
against a 90 % on-time target, the topic mix as a segmented bar, on-time and throughput lines, and model-quality bars.
Code: `landing/src/apps/insightCharts.tsx` (d3-sankey, d3-shape), `pages/Insights.tsx`.

## Yard board (`/yard`)
One screen, no page scroll at 1440×900: hubs ranked by pressure with utilisation gauges and bay lamps; a top-down **dock
plan** (bay stripes and wheel stops, a parked van in occupied bays, hatched held bays, the inbound queue at the gate);
bay instruments; the inbound list; a **Gantt** of holds and inbound ETA markers where clicking an empty slot holds it
(conflicts return the nearest free intervals); and an hourly utilisation **heat strip** with the peak and the current
hour marked. Code: `landing/src/apps/pages/Yard.tsx`.
