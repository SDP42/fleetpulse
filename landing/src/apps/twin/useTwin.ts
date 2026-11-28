// City Twin: deck.gl layers over the MapLibre map (UI-UX-SPEC §5.2, P0-3).
// Comet trails per van (risk-coloured, 90 s tail), extruded live-risk hexes, 3D charger and bay columns,
// pulsing flood cells and an optional emergency corridor beam. Drawn on a deck canvas stacked inside the map
// container (overlaid, not interleaved: interleaving needs MapLibre ≤5),
// so nothing can overflow onto the side panels.
import { MapboxOverlay } from '@deck.gl/mapbox'
import { ColumnLayer, PathLayer, ScatterplotLayer } from '@deck.gl/layers'
import { TripsLayer } from '@deck.gl/geo-layers'
import { HexagonLayer } from '@deck.gl/aggregation-layers'
import type { Map as MLMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

export type TwinVan = { vehicle_id: string; lat: number; lon: number; risk?: number; tone?: string }
export type TwinStation = { id: string; lat: number; lon: number; queue: number; ports: number; occupied: number; status?: string; reliability?: number }
export type TwinBay = { id: string; lat: number; lon: number; occupied: number; capacity: number; wait?: number | null }
export type TwinHazard = { id: string; lat: number; lon: number; confidence: number; radius_m?: number }
export type TwinLayers = { trails: boolean; hex: boolean; infra: boolean; hazards: boolean }
export type TwinData = {
  layers?: Partial<TwinLayers>
  stations?: TwinStation[]
  bays?: TwinBay[]
  hazards?: TwinHazard[]
  corridor?: [number, number][] | null
  orbit?: boolean
}

const TAIL_S = 90
type RGB = [number, number, number]
// EICAS roles (styles/cockpit.css): green normal, amber caution, red warning, cyan selected/info, steel neutral
const MINT: RGB = [79, 209, 139], AMBER: RGB = [242, 169, 59], RED: RGB = [240, 82, 79], SKY: RGB = [76, 201, 240], VIOLET: RGB = [159, 176, 191]
export const toneRgb = (tone?: string): RGB => (tone === 'urgent' ? RED : tone === 'high' ? AMBER : tone === 'monitor' ? SKY : MINT)
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Attach the twin overlay to a MapLibre map; feed it vans every poll. */
export function useTwin(map: React.MutableRefObject<MLMap | null>, styleReady: boolean, vans: TwinVan[], data?: TwinData) {
  const overlay = useRef<MapboxOverlay | null>(null)
  const trails = useRef(new Map<string, { path: [number, number][]; ts: number[]; tone?: string }>())
  const t0 = useRef(performance.now())
  const latest = useRef({ vans, data })
  latest.current = { vans, data }

  // record positions into trails (seconds since mount)
  useEffect(() => {
    if (!data) return
    const now = (performance.now() - t0.current) / 1000
    for (const v of vans) {
      const tr = trails.current.get(v.vehicle_id) ?? { path: [], ts: [] }
      const last = tr.path.at(-1)
      if (!last || last[0] !== v.lon || last[1] !== v.lat) {
        tr.path.push([v.lon, v.lat])
        tr.ts.push(now)
      }
      while (tr.ts.length > 2 && now - tr.ts[0] > TAIL_S + 5) (tr.ts.shift(), tr.path.shift())
      tr.tone = v.tone
      trails.current.set(v.vehicle_id, tr)
    }
  }, [vans, !!data])

  useEffect(() => {
    const m = map.current
    if (!m || !styleReady || !data) return
    const ov = new MapboxOverlay({ interleaved: false, layers: [] })
    m.addControl(ov as any)
    overlay.current = ov
    let raf = 0
    const still = reduced()
    const frame = () => {
      const { vans: vs, data: d } = latest.current
      if (!d) return
      const L = { trails: true, hex: true, infra: true, hazards: true, ...d.layers }
      const now = (performance.now() - t0.current) / 1000
      const pulse = still ? 0.5 : (Math.sin(now * 2.2) + 1) / 2
      const paths = [...trails.current.entries()].filter(([, t]) => t.path.length > 1).map(([id, t]) => ({ id, ...t }))
      const layers: any[] = []
      // City-scale risk density: fades out as the camera comes in, gone at street level (a 650 m hex would wall the view)
      const z = m.getZoom()
      const hexFade = Math.max(0, Math.min(1, (13.2 - z) / 1.4))
      if (L.hex && hexFade > 0) layers.push(new HexagonLayer<TwinVan>({
        id: 'twin-hex', data: vs.filter((v) => (v.risk ?? 0) > 0), getPosition: (v) => [v.lon, v.lat],
        getElevationWeight: (v) => v.risk ?? 0, elevationAggregation: 'SUM', getColorWeight: (v) => v.risk ?? 0, colorAggregation: 'MAX',
        radius: 650, extruded: true, elevationScale: 1.4 * hexFade, coverage: 0.62, opacity: 0.22 * hexFade, pickable: false,
        material: { ambient: 0.55, diffuse: 0.5, shininess: 24, specularColor: [60, 64, 68] },
        colorRange: [[28, 44, 38], [38, 78, 58], [79, 209, 139], [214, 190, 90], [242, 169, 59], [240, 82, 79]],
        colorDomain: [0, 100], updateTriggers: { getElevationWeight: vs.length, elevationScale: hexFade },
      }))
      if (L.trails) layers.push(new TripsLayer<any>({
        id: 'twin-trails', data: paths, getPath: (t) => t.path, getTimestamps: (t) => t.ts, getColor: (t) => toneRgb(t.tone),
        widthMinPixels: 1.5, widthMaxPixels: 2.5, capRounded: true, jointRounded: true, trailLength: TAIL_S, currentTime: now, fadeTrail: true, opacity: 0.7,
      }))
      if (d.corridor && d.corridor.length > 1) layers.push(new PathLayer({
        id: 'twin-corridor', data: [{ path: d.corridor }], getPath: (x: any) => x.path, getColor: [...RED, 90 + pulse * 120] as any,
        widthUnits: 'meters', getWidth: 600, capRounded: true, updateTriggers: { getColor: pulse },
      }))
      if (L.hazards && d.hazards?.length) layers.push(new ScatterplotLayer<TwinHazard>({
        id: 'twin-hazards', data: d.hazards, getPosition: (h) => [h.lon, h.lat], radiusUnits: 'meters',
        getRadius: (h) => (h.radius_m ?? 600) * (0.95 + pulse * 0.08), getFillColor: (h) => [...SKY, 18 + h.confidence * 30 * pulse] as any,
        getLineColor: [...SKY, 180] as any, lineWidthMinPixels: 1, stroked: true, updateTriggers: { getRadius: pulse, getFillColor: pulse },
      }))
      if (L.infra && d.stations?.length) layers.push(new ColumnLayer<TwinStation>({
        id: 'twin-chargers', data: d.stations, getPosition: (s) => [s.lon, s.lat], diskResolution: 16, radius: 38, extruded: true,
        material: { ambient: 0.4, diffuse: 0.7, shininess: 48, specularColor: [90, 96, 100] },
        getElevation: (s) => 90 + s.queue * 140, elevationScale: 1, pickable: true,
        getFillColor: (s) => (s.status && s.status !== 'online' ? RED : (s.reliability ?? 100) < 50 ? AMBER : s.occupied >= s.ports ? AMBER : MINT).concat(235) as any,
        updateTriggers: { getElevation: d.stations.map((s) => s.queue).join(), getFillColor: d.stations.map((s) => `${s.status}${s.occupied}${s.reliability}`).join() },
      }))
      if (L.infra && d.bays?.length) layers.push(new ColumnLayer<TwinBay>({
        id: 'twin-bays', data: d.bays, getPosition: (b) => [b.lon, b.lat], diskResolution: 4, radius: 34, angle: 45, extruded: true,
        material: { ambient: 0.4, diffuse: 0.7, shininess: 48, specularColor: [90, 96, 100] },
        getElevation: (b) => 50 + (b.wait ?? 0) * 18, getFillColor: (b) => (b.occupied >= b.capacity ? [...AMBER, 230] : [...VIOLET, 210]) as any,
        updateTriggers: { getElevation: d.bays.map((b) => b.wait).join(), getFillColor: d.bays.map((b) => b.occupied).join() },
      }))
      ov.setProps({ layers })
      if (d.orbit && !still) m.setBearing((m.getBearing() + 0.04) % 360)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      try { m.removeControl(ov as any) } catch { /* map already removed */ }
      overlay.current = null
    }
  }, [styleReady, !!data])
}
