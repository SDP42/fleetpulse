# FleetPulse v2 · Visual upgrade research

> **Planning document.** Written during the build to decide what to make. Not everything here was built: see the README section *Built vs planned* for what actually runs.


This was researched Sat 28 Nov, around 19:00 IST, for feature freeze on Sun 29 Nov at 17:00 IST. It builds on `UI-UX-SPEC.md` §2 (one hero, show causality, the map is alive, honest by design) and `IDEATION.md` §2 and §5. Every item below is tied to a real field in the stream or the API. Nothing here is decoration for its own sake.

**Installed versions (checked in `landing/node_modules`):** maplibre-gl 6.20.0, deck.gl 9.4.2 (`core`, `layers`, `geo-layers`, `aggregation-layers`, `mapbox`, `mesh-layers`, and `extensions`, which is present transitively but not in package.json), luma.gl 9.4.2 (`core`, `engine`, `shadertools`; there is **no** `@luma.gl/effects`), three 0.187, R3F 9.8, drei 10.7, @react-three/postprocessing 3.2, framer-motion 14.14.

**Already built (don't rebuild these):** `kit/Ticker` (rolling numbers, reduced-motion aware), `KpiTicker` + sparkline, `FactorBars`, `Beam` (SVG dash beam), `ToastStack`, `StateRibbon`, `.skel` shimmer, `useTwin` (TripsLayer trails, HexagonLayer risk, ColumnLayer chargers and bays, hazard pulses, corridor), the X-Ray particle swimlane, and `Twin3D`.

**Ranking score** = (video impact 1–5 × honesty 1–5) ÷ effort in hours. "Honesty" means the visual encodes a real value or a real cause→effect from the stream.

| # | Upgrade | Routes | Effort | Impact | Honesty | Score |
|---|---|---|---|---|---|---|
| 1 | 3D buildings in the dark palette + sun tied to the IST clock (MapLibre `fill-extrusion` + `setLight`, deck `SunLight`) | /ops /command /city /hub /theatre | 45 min | 5 | 4 | **26.7** |
| 2 | Receive flash + latency chip when a clone's consumer group gets a record | /theatre, clone pages, /hub tiles | 40 min | 5 | 5 | **37.5**¹ |
| 3 | Causality arcs: a 3D light beam from the van to the partner asset that reacted (charger, bay, hospital) | /ops /command /theatre centre | 75 min | 5 | 5 | **20** |
| 4 | Marching-light route for the approved reroute | /ops /driver /command | 30 min | 4 | 5 | **40**¹ |
| 5 | Factor-bar "ghost" delta + Condense recompute pulse | /ops drawer, /command | 30 min | 4 | 5 | **40**¹ |
| 6 | "Condense core" R3F hero object driven by live msg/s and stage metrics | /hub /theatre | 100 min | 5 | 4 | **12** |
| 7 | Rain particle overlay scaled by live Open-Meteo `rain_mm_h` | /city /ops /driver | 50 min | 4 | 5 | **24** |
| 8 | Event-flow Sankey (input topic → stage → output → consumer group) | /xray side panel, /insights | 80 min | 4 | 5 | **15** |
| 9 | Radial gauges: consumer lag per group, SoC-at-arrival rings | /xray /energy | 50 min | 3 | 5 | **18** |
| 10 | Cinematic selection flight (pitch, bearing, zoom 15) so the buildings and arcs read | /ops /command, `?demo=1` | 20 min | 4 | 3 | **36**¹ |
| 11 | Command palette ⌘K (`cmdk`) | global | 75 min | 3 | 4 | **9.6** |
| 12 | Route transitions + shared-element (`layoutId`) from risk row to drawer | global, /ops | 40 min | 3 | 3 | **13.5** |
| 13 | Sound design (WebAudio, off by default) | global | 40 min | 2 | 4 | **12** |
| 14 | Night-mode van halos / headlight cones at night (from the same sun model) | /ops /city | 30 min | 3 | 3 | **18** |

¹ Cheap items score high on the formula. **Build order** weights video impact first, because a judge has to *see* it: **1 → 10 → 3 → 2 → 4 → 5 → 7 → 6 → 8 → 9 → 11 → 12 → 14 → 13.** Items 1 and 10 have to ship together. Buildings only render at zoom 14 or higher, and the twin currently opens at 11.3.

**Rejected or deprioritised (and why):**
- **deck.gl `PostProcessEffect`.** It needs `@luma.gl/effects@9.4.2`, which isn't installed. It also has no bloom pass, and its passes (vignette, noise, tilt-shift) are pure decoration.
- **Terrain and hillshade.** OpenFreeMap has no DEM, and Mumbai is nearly flat, so there's little honest signal. The keyless AWS Terrarium tiles (`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`, `encoding:'terrarium'`) would work, but they put raster tiles in the product and cost GPU for almost no relief.
- **Interleaved deck.** It's broken with MapLibre 6, as noted.
- **Skeleton shimmer.** It already exists (`.skel`).
- **Glow everywhere.** The spec forbids it.

---

## 0. Verified: 3D buildings on OpenFreeMap with MapLibre GL 6

I fetched the style JSONs today (`https://tiles.openfreemap.org/styles/{positron,liberty,dark}`).

| Style | Vector source id | Building layer | `source-layer` | Type |
|---|---|---|---|---|
| positron (our dark base, restyled by `applyDark`) | `openmaptiles` | `building`, minzoom 12 | **`building`** | `fill` only (flat) |
| liberty (our `street` theme) | `openmaptiles` | `building` z13–14 (flat) **and `building-3d` minzoom 14** | **`building`** | `fill-extrusion` with `["get","render_height"]`, `["get","render_min_height"]`, filter `["!",["has","hide_3d"]]` |
| dark (exists, unused) | `openmaptiles` | `building` | `building` | `fill` |

**Answer: yes.** MapLibre GL 6 supports `fill-extrusion`. OpenFreeMap's own liberty style ships a working `fill-extrusion` layer on `source-layer: "building"` with the OpenMapTiles attributes `render_height` and `render_min_height` (metres). Positron has the same source and the same attributes but only draws flat fills, so we add our own extrusion layer to it.

**Caveats:**
- The building geometry in the tiles only starts at roughly **z13**, and the extruded layer should start at **z14**. Our twin opens at `zoom 11.3`, so buildings appear only after a camera flight (item 10).
- OSM height coverage in Mumbai is patchy. OpenMapTiles derives `render_height` from `height`, otherwise from `building:levels` × ~3.66 m, otherwise a small default. Expect a believable low-rise carpet with real towers (BKC, Lower Parel, Worli) where they're mapped. Don't caption it as "real heights everywhere". Say "OSM buildings".
- deck.gl runs **non-interleaved** (its canvas sits above the MapLibre canvas). Buildings never hide trails, arcs or columns: deck always draws on top. That's actually good for readability. Keep the building opacity at 0.85–0.9 so the hex risk columns read as "above the city".
- **Naming trap.** `MapView`'s line effect deletes every layer and source whose id starts with `fp-` that isn't in the current `lines`. Don't name the building layer `fp-…`. Use `twin-buildings`.

**Exact spec.** Add it in `MapView` inside `m.once('style.load')` after `applyDark(m)`, dark theme only; for `street`, just recolour liberty's `building-3d`:

```ts
function addBuildings(m: MLMap) {
  if (m.getLayer('twin-buildings')) return
  const firstSymbol = m.getStyle().layers?.find((l) => l.type === 'symbol')?.id   // keep labels above buildings
  // fade the flat positron fill out as the extrusions come in (avoids z-fighting "double roofs")
  if (m.getLayer('building')) m.setPaintProperty('building', 'fill-opacity', ['interpolate', ['linear'], ['zoom'], 13.5, 1, 14.5, 0])
  m.addLayer({
    id: 'twin-buildings',
    type: 'fill-extrusion',
    source: 'openmaptiles',
    'source-layer': 'building',
    minzoom: 14,
    filter: ['!', ['has', 'hide_3d']],
    paint: {
      // graphite ramp by height: low-rise sits near --panel, towers lift towards --hairline/ink-3, never brighter than roads
      'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6],
        0, '#121b25', 15, '#16212d', 40, '#1c2937', 90, '#233244', 180, '#2c3d52'],
      // grow out of the ground between z14 and z14.6 (the classic 3D-buildings pattern; camera interpolation with data outputs is allowed)
      'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.6, ['coalesce', ['get', 'render_height'], 6]],
      'fill-extrusion-base':   ['interpolate', ['linear'], ['zoom'], 14, 0, 14.6, ['coalesce', ['get', 'render_min_height'], 0]],
      'fill-extrusion-opacity': 0.88,
      'fill-extrusion-vertical-gradient': true,
    },
  }, firstSymbol)
}
// street theme (liberty): recolour instead of adding
// m.setPaintProperty('building-3d', 'fill-extrusion-color', '#d9dde1')
```

**Dev check in the console** (`window.__fpMap` is already exposed in DEV):
```js
__fpMap.flyTo({ center: [72.866, 19.066], zoom: 15.2, pitch: 58, bearing: -25 })   // BKC
__fpMap.querySourceFeatures('openmaptiles', { sourceLayer: 'building' }).slice(0, 5).map(f => f.properties)
// expect { render_height, render_min_height, colour?, hide_3d? }
```

---

## 1. 3D buildings + a sun tied to the IST clock

**What it shows.** The real city at real scale, lit by the real sun position for Mumbai *right now*, or for the simulator clock when the run is simulated. At 19:00 IST the city is in dusk light. At 02:00 it's cool moonlight. Honesty: the light is computed, not chosen.

**Where.** Every `MapView theme="dark"`, which covers /ops, /command, /city, the /hub mini-twin and the /theatre centre.

**Implementation.**
- Buildings: see §0.
- Sun: about 25 lines of NOAA approximation inline, so no dependency. The alternative is `suncalc@1.9.0` (2022, ~3 KB), using `SunCalc.getPosition(date, 19.076, 72.877)`.

```ts
// sun.ts — azimuth (deg from north, clockwise) and altitude (deg) for Mumbai
export function sunPos(d: Date, lat = 19.076, lon = 72.877) {
  const rad = Math.PI / 180, days = d.getTime() / 864e5 - 10957.5           // days since J2000
  const M = (357.5291 + 0.98560028 * days) * rad
  const L = (280.459 + 0.98564736 * days) * rad + (1.915 * Math.sin(M) + 0.02 * Math.sin(2 * M)) * rad
  const e = 23.439 * rad, dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
  const lst = (280.16 + 360.9856235 * days) * rad + lon * rad, H = lst - ra, φ = lat * rad
  const alt = Math.asin(Math.sin(φ) * Math.sin(dec) + Math.cos(φ) * Math.cos(dec) * Math.cos(H))
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(φ) - Math.tan(dec) * Math.cos(φ)) + Math.PI
  return { az: az / rad, alt: alt / rad }
}
// in MapView, every 60 s (and on style.load):
const { az, alt } = sunPos(simNow ?? new Date())
const day = alt > 0
m.setLight({ anchor: 'map', position: [1.4, az, Math.min(85, Math.max(25, 90 - alt))],   // [radial, azimuthal°, polar°]
  color: day ? (alt < 12 ? '#ffc58a' : '#fff4e6') : '#7fa8d6', intensity: day ? 0.35 + Math.min(alt, 50) / 200 : 0.18 })
```

- Use the same sun for deck's columns and hexes: `import { LightingEffect, AmbientLight, _SunLight as SunLight } from '@deck.gl/core'`. Then `new MapboxOverlay({ interleaved:false, effects:[new LightingEffect({ ambient:new AmbientLight({intensity:0.9}), sun:new SunLight({ timestamp: simNow, color:[255,236,210], intensity: day?1.1:0.25 }) })] })`. `SunLight` computes its direction from the timestamp and the viewport's lat/lon, so the deck pillars and the MapLibre buildings agree.
- Add a small caption chip in the TwinLegend: "☼ sun 214° · 6° · IST 18:52" (or "sim clock"). It makes the honesty visible.

**Perf.** Extrusions at z14–15 over Mumbai are a few thousand polygons per tile. MapLibre handles that easily on an M-series Air, and 41 vans is negligible. The cost only kicks in at z≥14 (`minzoom`). `setLight` once a minute is free.

**Reduced motion.** It's static either way. The only motion is the z14→14.6 grow-in, and that's a zoom interpolation, not an animation.

**Risk.** Low. If the OSM heights look flat in our area, raise `fill-extrusion-height` by `* 1.2` and caption it "OSM buildings". Don't fake heights.

## 2. Receive flash + latency chip (consumer-group receipt)

**What it shows.** The exact moment a partner's consumer group receives a record, and how long it took from the triggering raw event. This is the core Condense proof on video.

**Where.** /theatre tiles, each clone's `/c/<name>` inbox row, and the /hub persona tiles (flash when that persona's KPI changes).

**Implementation.** `onLive` already delivers `clone` messages with `{clone, via, item, request_event_id}`. Compute the latency as `Date.now() - Date.parse(item.created_at ?? msg.ts)`, or better the backend `request_event` ts → clone ack ts if exposed.

```tsx
const ctl = useAnimationControls()
useEffect(() => onLive((m) => { if (m.type === 'clone' && m.data.clone === name) {
  setLat(m.data.latency_ms); if (!reduce) ctl.start({ boxShadow: [`0 0 0 0 ${brand}00`, `0 0 0 3px ${brand}cc`, `0 0 0 0 ${brand}00`] }, { duration: .6 }) } }), [])
<motion.section animate={ctl} className="tile">…<span className="lat-chip mono">+{(lat/1000).toFixed(1)} s</span></motion.section>
```

Use a ring (box-shadow spread) in the brand colour. That isn't the "glow" the spec bans, because it's a 600 ms state signal, not ambient decoration. Pair it with the existing `Beam` from the centre to the tile, launched with the same message.

**Perf.** Nil. **Reduced motion:** no ring animation; the latency chip text still updates, and a static 1 px brand border stays for 2 s. **Risk:** low. Dedupe on `request_event_id` (the clones have two paths, and the first one wins).

## 3. Causality arcs: van → the asset that reacted

**What it shows.** When Condense emits a `partner.request` or `alert` and a partner acts, a light beam arcs from the **van** to the **physical thing that reacted**: the charger VoltGrid reserved (station lat/lon is in `fleet.stations`), the bay ServiceBay booked (`fleet.zones`), the hospital for Lifeline, or the reassigned van (EV-26). It shows causality on the map, in topic colours (`workflow #8b7bff`, `alerts #ff5468`). Only draw an arc when both endpoints are real coordinates. Clones without a place (ShieldSure, PulseChat, FleetFin) get no arc; they get the tile flash (item 2) instead.

**Where.** /ops and /command (the twin), and the /theatre centre twin.

**Implementation.** `ArcLayer` can't animate a travelling head, so draw the arc as a 3D parabola path in a `TripsLayer` (which extends `PathLayer`, so z works) with spawn-relative timestamps. Put it inside the existing `useTwin` rAF frame:

```ts
type Arc = { id: string; path: [number, number, number][]; ts: number[]; color: RGB; born: number }
const arcs = useRef<Arc[]>([])
function spawnArc(from: [number, number], to: [number, number], color: RGB, now: number) {
  const N = 48, dist = Math.hypot(to[0] - from[0], to[1] - from[1]) * 111_000            // ≈ metres
  const path = Array.from({ length: N + 1 }, (_, i) => { const f = i / N
    return [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f, Math.sin(Math.PI * f) * Math.min(2500, dist * 0.35)] as [number, number, number] })
  arcs.current.push({ id: `${now}`, path, ts: path.map((_, i) => now + (i / N) * 0.9), color, born: now })  // 0.9 s travel
}
// in frame():
arcs.current = arcs.current.filter((a) => now - a.born < 2.4)
layers.push(new TripsLayer<Arc>({ id: 'twin-arcs', data: arcs.current, getPath: (a) => a.path, getTimestamps: (a) => a.ts,
  getColor: (a) => a.color, widthMinPixels: 3, trailLength: 0.45, currentTime: now, fadeTrail: true, capRounded: true }))
// faint static ArcLayer "wake" that fades over 2.4 s so the link stays readable in the video:
layers.push(new ArcLayer<Arc>({ id: 'twin-arc-wake', data: arcs.current, getSourcePosition: (a) => a.path[0], getTargetPosition: (a) => a.path.at(-1)!,
  getSourceColor: (a) => [...a.color, 120 * (1 - (now - a.born) / 2.4)], getTargetColor: (a) => [...a.color, 160 * (1 - (now - a.born) / 2.4)],
  getHeight: 0.35, getWidth: 2, updateTriggers: { getSourceColor: now, getTargetColor: now } }))
```

Feed it from `onLive`: for a `clone` message, resolve `item.subject` → the trip's `vehicle_id` → van lon/lat and the target asset → `spawnArc`. Add a `ScatterplotLayer` "landing ring" at the target for 600 ms, and a latency label via `TextLayer` ("+1.8 s", mono).

**Perf.** At most around 10 arcs alive × 49 vertices, which is trivial. **Reduced motion:** skip the TripsLayer head and show only the ArcLayer, at constant alpha for 3 s. **Risk:** medium. It depends on resolving subject → van → asset. Fall back to no arc rather than a guessed endpoint.

## 4. Marching-light route for the approved reroute

**What it shows.** After Approve, the new route (the `cmp-*` line with `recommended: true`, or the updated `plan-<vid>`) "flows" in the direction of travel. That's the visible effect of the human decision going back through the stream. Only the approved or selected route marches; everything else stays static.

**Where.** /ops (selected and recommended), /driver (the active route), /command.

**Implementation.** The routes are MapLibre line layers in `MapView`, so use the stepped `line-dasharray` technique (it works in MapLibre 6, and dasharray isn't interpolable, so step through a sequence):

```ts
const SEQ = [[0,4,3],[0.5,4,2.5],[1,4,2],[1.5,4,1.5],[2,4,1],[2.5,4,0.5],[3,4,0],[0,0.5,3,3.5],[0,1,3,3],[0,1.5,3,2.5],[0,2,3,2],[0,2.5,3,1.5],[0,3,3,1],[0,3.5,3,0.5]]
// add an overlay layer on the same source: id `${id}-march` (NOT prefixed fp- if you want the cleanup to ignore it — or include it in keep set)
m.addLayer({ id: `${id}-march`, type: 'line', source: id, paint: { 'line-color': '#e8f6ff', 'line-width': 2, 'line-opacity': .9, 'line-dasharray': SEQ[0] } })
let step = 0; const tick = (t: number) => { const s = Math.floor(t / 60) % SEQ.length; if (s !== step) { m.setPaintProperty(`${id}-march`, 'line-dasharray', SEQ[s]); step = s } raf = requestAnimationFrame(tick) }
```

Extend `Line` with `march?: boolean`. Keep the cleanup in mind: name the layer `fp-<id>-march` and add it to the `keep` set when `l.march`.

**Perf.** One paint-property update about every 60 ms on one layer, which is negligible. **Reduced motion:** a static dashed overlay. **Risk:** low.

## 5. Factor-bar ghost delta + "Condense recomputed" pulse

**What it shows.** When `trip.risk.components` change, the previous value stays as a 30 % ghost bar for 3 s, and the new bar grows with a `+12 pts` delta label and a `CondenseTag` ("stage E · 3 ms"). It shows *why* the score moved, which is principle 2.

**Where.** The /ops drawer "Why" section and the /command case thread.

**Implementation.** In `kit/FactorBars`, keep `prev = useRef(components)`. Render a `<span className="fb-ghost" style={{width: prev%}}/>` under a `motion.span` animating `width` to the new value. Show the delta chip when `|Δ| ≥ 1`. Update `prev` 3 s later. Also pulse `RiskBadge` with a scale of 1→1.06→1 over 400 ms.

**Perf.** Nil. **Reduced motion:** the new width is set instantly, and the ghost and delta text still show (they're information, not motion). **Risk:** low.

## 6. "Condense core": the R3F hero object

**What it shows.** The pipeline itself as an object: a violet core (stages A–F as six stacked torus rings), with four input streams converging from the left in topic colours and five outputs leaving. The **particle emission rate = live msg/s** from `onLive` (the same counter as X-Ray's `eps`). The **ring brightness per stage = that stage's in-count / p95** from `pipeline.metrics`. `rejected` particles fall out red. The ring rotation speed is constant; only data changes intensity, so a judge can read "busier = brighter".

**Where.** /hub left hero (replacing or alternating with the mini twin) and the /theatre centre cell (on top of the twin, or toggled).

**Implementation.** Reuse the landing's post stack (`Bloom mipmapBlur`, `Vignette`) without chromatic aberration or noise, which hurt 1080p legibility.

```tsx
<Canvas dpr={[1, 1.5]} frameloop={reduce ? 'demand' : 'always'} camera={{ position: [0, 1.2, 7], fov: 35 }}>
  <color attach="background" args={['#0b1118']} />
  {STAGES.map((s, i) => <mesh key={s} position={[0, (i - 2.5) * 0.28, 0]} rotation={[Math.PI / 2, 0, 0]}>
    <torusGeometry args={[1.1, 0.035, 12, 96]} /><meshStandardMaterial color="#8b7bff" emissive="#8b7bff" emissiveIntensity={0.3 + heat[s] * 1.4} toneMapped={false} /></mesh>)}
  <Streams eps={eps} />          {/* one InstancedMesh (≤400 instances) of small spheres moving along 9 CatmullRomCurve3 paths; spawn rate = eps (capped 60/s) */}
  <Html position={[0, -1.3, 0]} center><span className="mono">{eps.toFixed(0)} msg/s · fleetpulse-processor</span></Html>
  <EffectComposer multisampling={0}><Bloom intensity={0.9} luminanceThreshold={0.6} mipmapBlur /><Vignette offset={0.2} darkness={0.7} /></EffectComposer>
</Canvas>
```

Update the instances in `useFrame` with one `setMatrixAt` loop, keeping colours per instance via `instanceColor`. Lazy-load it with `React.lazy` so /hub's first paint isn't blocked.

**Perf.** One instanced draw + 6 tori + bloom at dpr 1.5: about 2–4 ms/frame on an M1/M2 Air. Pause it with `frameloop="never"` when the tab is hidden or the element is off-screen (an IntersectionObserver). Don't run it at the same time as a full-screen deck twin in the same viewport at dpr 2.

**Reduced motion.** `frameloop="demand"`, no particles, ring brightness still reflects the metrics, and it re-renders when the metrics poll.

**Risk.** Medium (craft time). Ship the static rings + label first (40 min), then the particles.

## 7. Rain overlay scaled by live Open-Meteo rain

**What it shows.** Rain streaks over the map whose **density and speed = `weather.rain_mm_h`** (from `/api/city/live`, already shown as a number on /city). At 0 mm/h nothing renders, which is honest. If the value comes from a scenario, show `StateRibbon state="simulated"` "SIMULATED rain 18 mm/h". This visually links rain → flood cells (already pulsing) → reroute.

**Where.** /city, /ops (as a toggle in TwinLegend, on by default when rain > 0.5), and /driver (light theme: darker streaks).

**Implementation.** One absolutely positioned 2D `<canvas>` inside the map container, with `pointer-events:none` and `z-index` above deck.

```ts
const n = Math.min(900, Math.round(rain * 45)), speed = 9 + rain * 0.6, slant = 1.8   // px/frame; slant ≈ wind
// pool of {x,y,len}; each frame: ctx.clearRect; ctx.strokeStyle='rgba(160,200,255,.28)'; ctx.lineWidth=1; beginPath; for each drop: moveTo(x,y); lineTo(x+slant*len/speed, y+len); y+=speed; wrap; stroke()
```

Add an optional bottom "puddle" tint: a 6 % sky wash at the bottom gradient, only when rain > 10.

**Perf.** ≤900 line segments in one path: under 1 ms/frame. Stop the rAF when `rain < 0.5`.

**Reduced motion.** No particles. Show a static diagonal-hatch overlay (CSS `repeating-linear-gradient`) at an opacity proportional to rain, plus the "Rain 12 mm/h" chip.

**Risk.** Low. Watch the 1080p contrast: streak alpha ≤0.3.

## 8. Event-flow Sankey

**What it shows.** The last 60 s of real traffic: input topics (4) → Condense stages (accepted vs rejected at B) → output topics (5) → consumer groups (persona apps + clones). Band width = message count. It's the static, readable complement to X-Ray's particles, and it's easy to read in a paused video frame.

**Where.** /xray (a collapsible "Flow · last 60 s" panel under the swimlane), and /insights hero.

**Implementation.** Counts already exist: `counts.current[topic]` in Xray.tsx, plus `kafka.groups[].lag_by_topic` and the stage in/out from metrics. Either hand-roll it (columns are fixed, so the layout is just cumulative y offsets; draw bands as cubic Béziers `M x0 y0 C xm y0, xm y1, x1 y1` with `stroke-width = value*k` and `stroke-opacity .55`, coloured by `topicColor`), or add **`d3-sankey@0.12.3`** (2019, stable, ~6 KB; `sankey().nodeWidth(10).nodePadding(14).extent([[0,0],[w,h]])` + `sankeyLinkHorizontal()`). Hand-rolling avoids the d3 types and is about 80 lines. Animate the widths with framer `motion.path` `animate={{ strokeWidth }}` on each 2 s poll.

**Perf.** About 30 paths. **Reduced motion:** widths update without tweening. **Risk:** low. Keep the "rejected" band dashed red (the spec topic colour).

## 9. Radial gauges

**What it shows.**
- /xray: one ring per consumer group, where the arc = lag ÷ 1,000 (the §6 degraded threshold). Mint below 100, amber below 1,000, red at 1,000 or more. Centre: lag number (`Ticker`).
- /energy: per-van **arrival-SoC ring** (the predicted SoC at the next charger), with a tick mark at the 10 % reserve.

**Implementation.** `kit/Gauge({value, max, tone, label})`: an SVG `circle` with `strokeDasharray={C}` and `strokeDashoffset={C*(1-f)}` on a 270° sweep (rotate -225°), a `motion.circle` animating the offset over 600 ms, and a centre `<Ticker>`. It's about 30 lines.

**Perf.** Nil. **Reduced motion:** no tween. **Risk:** low.

## 10. Cinematic selection flight

**What it shows.** Selecting a trip (or the auto-select in `?demo=1`) flies to the van at the 3D-readable zoom, so buildings, arcs and the marching route are visible. Deselecting returns to the overview pitch.

**Where.** /ops, /command, and the theatre centre in demo mode.

**Implementation.** In `MapView`, add a prop `focus?: {lon, lat} | null`:

```ts
m.flyTo({ center: [f.lon, f.lat], zoom: 15.2, pitch: 58, bearing: (m.getBearing() - 25) % 360, duration: reduce ? 0 : 1600, essential: false, curve: 1.3,
  padding: { left: 340, right: 420, top: 40, bottom: 40 } })   // keep the van centred between the rail and the drawer
```

The overview stays `zoom 11.8, pitch 45`. `useTwin`'s orbit (`d.orbit`) should pause while focused.

**Reduced motion.** `jumpTo` (with `essential:false`, MapLibre already respects reduced motion). **Risk:** low. Make sure the existing `fit` and `follow` effects don't fight it (focus wins, and fit only runs on compare).

## 11. Command palette ⌘K

**What it shows.** Jump to any trip, van, clone or experience, ranked by risk. Typing "DL-17" shows the live risk badge in the result row. It reads as "a real product" in the video.

**Implementation.** **`cmdk@1.1.1`** (pacocoursey, published 2025, React 19-compatible, unstyled, ~5 KB). `<Command.Dialog open onOpenChange label="Search FleetPulse">` with `Command.Input`, plus `Command.Group`s for Trips (from `/api/runs/current/fleet`), Vans, Apps (from the Shell's route list) and Experiences. `onSelect` → `navigate('/ops?trip=…')`. Bind ⌘K/Ctrl-K in `Shell`. Style it as a `GlassPanel`.

**Reduced motion.** No scale-in. **Risk:** low. If you don't want a dependency, a hand-rolled list with `fuzzy includes` takes about 60 min.

## 12. Route transitions + shared element

**Implementation.** In the app router, add `<AnimatePresence mode="wait"><motion.div key={location.pathname} initial={{opacity:0,y:6}} animate={{opacity:1,y:0}} exit={{opacity:0}} transition={{duration:.18,ease:[.2,.8,.2,1]}}>`. Use opacity and transform only. Avoid long exits, because each route mounts a new MapLibre instance (about 300–600 ms of tile load), and a long exit doubles the GPU contexts. Shared element: give the risk row's score `layoutId={`risk-${trip_id}`}` and the drawer's `RiskBadge` the same `layoutId`, so selecting a row visibly carries the score into the drawer.

**Reduced motion.** Framer's `MotionConfig reducedMotion="user"` at the root makes all of these instant. Add it once; it also covers items 2, 5 and 9. **Risk:** low.

## 13. Sound design (off by default)

**Implementation.** No assets and no dependency. WebAudio synthesis in `kit/sound.ts`:
- alert: a 2-note sine, 660→520 Hz, 90 ms each, gain 0.05
- partner receipt: a soft 1,200 Hz click, 25 ms
- Approve: a major-third chime, 523 + 659 Hz, 300 ms decay

Toggle it with a header speaker icon (`lucide Volume2/VolumeX`), and store the setting in `localStorage` inside try/catch. Create the `AudioContext` lazily on the first user gesture (autoplay policy). Rate-limit to ≤4 sounds/s. Useful in the recorded video if mixed low. **Risk:** low.

## 14. Night halos (same sun model)

When `sunPos().alt < -6`, the deck van `ScatterplotLayer` gets a soft 40 m halo in the tone colour at alpha 50, and the TripsLayer trail width goes +1 px. That makes the night city readable, and it's driven by the clock, not a toggle. It's about 30 min and reuses item 1. **Reduced motion:** n/a (static).

---

## Perf budget (MacBook Air, 41 vans, 1440×900, dpr 2)

| Item | GPU/CPU per frame | Note |
|---|---|---|
| Existing `useTwin` (setProps every rAF) | ~2–4 ms | Re-creating layer objects every frame is fine at this data size |
| Buildings z14+ | ~1–3 ms | Only after the flight; `minzoom 14` |
| Arcs (≤10) | <0.5 ms | |
| Rain (≤900 streaks) | <1 ms | Stops at rain 0 |
| Condense core | 2–4 ms | Pause off-screen; dpr ≤1.5 |
| **Don't** | | Run the Condense core *and* a full-bleed twin at dpr 2 in the same viewport, or add deck `PostProcessEffect` |

Global reduced motion: wrap the app in `<MotionConfig reducedMotion="user">`. Keep using `reduced()` in `useTwin` (it already stops the pulse and orbit), and add `frameloop="demand"` for R3F.

## New dependencies (all optional, all old enough)

| Package | Version | Why | Can skip? |
|---|---|---|---|
| `cmdk` | 1.1.1 | Command palette (item 11) | Yes, hand-roll it |
| `d3-sankey` | 0.12.3 | Sankey layout (item 8) | Yes, the columns are fixed, so hand-roll it |
| `suncalc` | 1.9.0 | Sun position (item 1) | Yes, the inline `sunPos` above |
| `@deck.gl/extensions` | 9.4.2 | Only if you want `PathStyleExtension` dashes in deck; already in node_modules transitively, so pin it explicitly if used | Yes, not needed for this plan |
