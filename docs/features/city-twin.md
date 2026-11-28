# City Twin (deck.gl over MapLibre)

**Problem.** The dispatcher map showed vans floating on a flat map, and DOM markers could bleed over the side panels.

**What it does.** `landing/src/apps/twin/useTwin.ts` adds a deck.gl overlay to any `MapView` that receives a `twin` prop:

| Layer | Shows | Source |
|---|---|---|
| Trails (`TripsLayer`) | comet tail per van over the last 90 s, coloured by risk band | live positions (`/api/geo/live`), buffered in the browser |
| Risk density (`HexagonLayer`) | extruded 650 m hexes; height = summed risk, colour = max risk | trip risk `R` computed in the transform (stage E) |
| Chargers (`ColumnLayer`) | height = queue length, colour = online / full / offline | `infra` charger status events |
| Bays (`ColumnLayer`) | height = expected wait, violet when full | loading-zone events |
| Flood cells (`ScatterplotLayer`) | pulsing circles where ≥3 vans slowed in rain | hazard detector in the transform |

Layer toggles sit top-left (`TwinLegend`). The map is pitched 45°; `?demo=1` adds a slow orbit.
`prefers-reduced-motion` stops the pulse and the orbit. The map container clips its children (`overflow: hidden;
contain: paint`), so markers can no longer overlap the rail or the drawer.

**Limits.** The deck canvas is overlaid, not interleaved (deck.gl 9's interleaved mode does not support MapLibre 6),
so labels draw under the columns. Trails start empty on page load and fill within seconds.
