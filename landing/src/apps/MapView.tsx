// MapLibre map with live vans (heading-rotated), route lines, hotspots and points. Keyless OpenFreeMap styles.
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { LngLatBoundsLike, Map as MLMap } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

maplibregl.setWorkerUrl(workerUrl)
import { useEffect, useRef, useState } from 'react'
import { useTwin, type TwinData } from './twin/useTwin'
import { lightFor } from './twin/sun'

export type Van = { vehicle_id: string; lat: number; lon: number; heading: number | null; tone?: string; speed_kph?: number; trip_id?: string | null; risk?: number }
export type Line = { id: string; coords: [number, number][]; color: string; width?: number; dashed?: boolean; opacity?: number }
export type Point = { id: string; lat: number; lon: number; kind: 'drop' | 'flood' | 'charger' | 'bay' | 'start' | 'issue'; label?: string; tone?: string; onClick?: () => void }

const STYLES = { dark: 'https://tiles.openfreemap.org/styles/positron', light: 'https://tiles.openfreemap.org/styles/positron', street: 'https://tiles.openfreemap.org/styles/liberty' }

// Dark basemap = OpenFreeMap positron restyled at load (not a CSS filter) so route lines and markers keep true colours.
// Explicit dark palette per layer family (Google-dark-like): keeps land / water / roads / labels distinct.
const DARK = { land: '#0c1014', landuse: '#121c27', park: '#11231c', water: '#0a2233', building: '#18232f',
  road: '#26394b', major: '#35506a', motorway: '#4a6884', rail: '#2c3846', boundary: '#40546a',
  text: '#a9b8c6', textMinor: '#7f909f', halo: '#0a0d10' }
function familyColor(id: string): string | null {
  if (/water|ocean|river|lake/.test(id)) return DARK.water
  if (/park|wood|forest|grass|landcover/.test(id)) return DARK.park
  if (/building/.test(id)) return DARK.building
  if (/motorway|trunk/.test(id)) return DARK.motorway
  if (/primary|secondary/.test(id)) return DARK.major
  if (/rail|transit/.test(id)) return DARK.rail
  if (/road|highway|street|bridge|tunnel|path|aeroway|runway/.test(id)) return DARK.road
  if (/boundary|admin/.test(id)) return DARK.boundary
  if (/landuse|residential|industrial|aerodrome/.test(id)) return DARK.landuse
  return null
}
function applyDark(m: MLMap) {
  for (const layer of m.getStyle().layers ?? []) {
    const id = layer.id.toLowerCase()
    if (id.startsWith('fp-')) continue
    try {
      if (layer.type === 'background') m.setPaintProperty(layer.id, 'background-color', DARK.land)
      else if (layer.type === 'fill') m.setPaintProperty(layer.id, 'fill-color', familyColor(id) ?? DARK.landuse), m.setPaintProperty(layer.id, 'fill-outline-color', 'rgba(0,0,0,0)')
      else if (layer.type === 'line') m.setPaintProperty(layer.id, 'line-color', familyColor(id) ?? DARK.road)
      else if (layer.type === 'symbol' && (layer as any).layout?.['text-field'] != null) {
        const major = /place|city|town|country|state/.test(id)
        m.setPaintProperty(layer.id, 'text-color', major ? DARK.text : DARK.textMinor)
        m.setPaintProperty(layer.id, 'text-halo-color', DARK.halo)
        m.setPaintProperty(layer.id, 'text-halo-width', 1.2)
      }
    } catch { /* layer without that paint property: leave it */ }
  }
}

// 3D OSM buildings (OpenMapTiles `building` layer, render_height in metres) in the graphite palette; grow in from z14.
function addBuildings(m: MLMap) {
  if (m.getLayer('twin-buildings') || !m.getSource('openmaptiles')) return
  const firstSymbol = m.getStyle().layers?.find((l) => l.type === 'symbol')?.id
  if (m.getLayer('building')) m.setPaintProperty('building', 'fill-opacity', ['interpolate', ['linear'], ['zoom'], 13.5, 1, 14.5, 0])
  m.addLayer({
    id: 'twin-buildings', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14,
    filter: ['!', ['has', 'hide_3d']],
    paint: {
      'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, '#121b25', 15, '#181e24', 40, '#1c2937', 90, '#233244', 180, '#2c3d52'],
      'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.6, ['coalesce', ['get', 'render_height'], 6]],
      'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.6, ['coalesce', ['get', 'render_min_height'], 0]],
      'fill-extrusion-opacity': 0.94,
      'fill-extrusion-vertical-gradient': true,
    },
  } as any, firstSymbol)
}

// heading chevron: filled glyph with a graphite keyline so it reads on any basemap tone
const ARROW = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="#0a0d10" stroke-width="1.6" stroke-linejoin="round" paint-order="stroke"><path d="M12 2.5l6.8 18.2L12 16.9l-6.8 3.8z"/></svg>`

export function MapView({ theme = 'dark', vans = [], lines = [], points = [], selected, onSelect, fit, center = [72.88, 19.08], zoom = 11.3, pitch = 0, follow, twin, focus, sunAt }: {
  theme?: keyof typeof STYLES
  vans?: Van[]
  lines?: Line[]
  points?: Point[]
  selected?: string | null
  onSelect?: (id: string) => void
  fit?: [number, number][] | null
  center?: [number, number]
  zoom?: number
  pitch?: number
  follow?: string | null
  /** City Twin overlay (deck.gl): trails, risk hexes, charger/bay columns, flood cells */
  twin?: TwinData
  /** cinematic flight to a selected van (key changes trigger a new flight) */
  focus?: { key: string; lon: number; lat: number } | null
  /** clock that drives the computed sun (simulator clock when simulated) */
  sunAt?: string | null
}) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<MLMap | null>(null)
  const ready = useRef(false)
  const markers = useRef(new Map<string, maplibregl.Marker>())
  const pins = useRef(new Map<string, maplibregl.Marker>())
  const headings = useRef(new Map<string, number>())
  const pending = useRef<() => void>(() => {})
  const [loading, setLoading] = useState(true)
  useTwin(map, !loading, vans, twin)

  useEffect(() => {
    const m = new maplibregl.Map({ container: el.current!, style: STYLES[theme], center, zoom, pitch, attributionControl: { compact: true } })
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right')
    m.once('style.load', () => {
      if (theme === 'dark') { applyDark(m); addBuildings(m) }
      setLoading(false); ready.current = true; pending.current()
    })
    // keep van arrows pointing along the true road heading when the map itself is rotated
    m.on('rotate', () => {
      const b = m.getBearing()
      for (const [id, mk] of markers.current) {
        const svg = mk.getElement().querySelector('svg') as SVGElement | null
        if (svg) svg.style.transform = `rotate(${(headings.current.get(id) ?? 0) - b}deg)`
      }
    })
    m.on('load', () => {
      ready.current = true
      pending.current()
    })
    map.current = m
    if (import.meta.env.DEV) (window as any).__fpMap = m
    return () => {
      m.remove()
      map.current = null
      ready.current = false
      markers.current.clear()
      pins.current.clear()
    }
  }, [theme])

  // vans: DOM markers, rotated arrow, smooth position updates
  useEffect(() => {
    const m = map.current
    if (!m) return
    const seen = new Set<string>()
    for (const v of vans) {
      seen.add(v.vehicle_id)
      let mk = markers.current.get(v.vehicle_id)
      if (!mk) {
        // MapLibre positions markers with a transform on the OUTER element; all visual scaling lives on the inner .van
        const wrap = document.createElement('div')
        wrap.className = 'van-anchor'
        wrap.innerHTML = `<div class="van">${ARROW}<span class="van-label">${v.vehicle_id}</span></div>`
        wrap.addEventListener('click', () => onSelect?.(v.vehicle_id))
        mk = new maplibregl.Marker({ element: wrap }).setLngLat([v.lon, v.lat]).addTo(m)
        markers.current.set(v.vehicle_id, mk)
      }
      mk.setLngLat([v.lon, v.lat])
      const d = mk.getElement().firstElementChild as HTMLElement
      d.className = `van ${v.tone || ''} ${selected === v.vehicle_id ? 'sel' : ''} ${v.trip_id === null && !v.tone && selected !== v.vehicle_id ? 'idle' : ''}`
      // fixed magnitude ramp: ring diameter follows risk (0..100), so the riskiest vans read first at any zoom
      d.style.setProperty('--mag', String(Math.max(0, Math.min(1, (v.risk ?? 0) / 100))))
      d.setAttribute('aria-label', `${v.vehicle_id}${v.speed_kph != null ? `, ${Math.round(v.speed_kph)} km/h` : ''}`)
      const svg = d.querySelector('svg') as SVGElement | null
      const prev = headings.current.get(v.vehicle_id)
      let h = v.heading ?? prev ?? 0 // a stopped van keeps pointing where it was going
      if (prev != null) h = prev + ((((h - prev) % 360) + 540) % 360) - 180 // shortest turn
      headings.current.set(v.vehicle_id, h)
      if (svg) svg.style.transform = `rotate(${h - m.getBearing()}deg)`
      svg?.setAttribute('color', selected === v.vehicle_id ? 'var(--sel)' : v.tone === 'urgent' ? 'var(--crit)' : v.tone === 'high' ? 'var(--warn)' : 'var(--live)')
    }
    for (const [id, mk] of markers.current) if (!seen.has(id)) (mk.remove(), markers.current.delete(id))
  }, [vans, selected, onSelect])

  // computed sun → map light (buildings and extrusions shade by the real sun position for that clock)
  useEffect(() => {
    const m = map.current
    if (!m || loading || theme !== 'dark') return
    const apply = () => { try { m.setLight(lightFor(sunAt ? new Date(sunAt) : new Date()).light) } catch { /* style not ready */ } }
    apply()
    const id = setInterval(apply, 60000)
    return () => clearInterval(id)
  }, [loading, theme, sunAt?.slice(0, 15)])

  // cinematic selection flight: zoom where the 3D buildings read, keep the van between the side panels
  useEffect(() => {
    const m = map.current
    if (!m || loading || !focus) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    m.flyTo({ center: [focus.lon, focus.lat], zoom: 15.2, pitch: 58, bearing: (m.getBearing() - 25) % 360, duration: reduce ? 0 : 1600, curve: 1.3, essential: false })
  }, [focus?.key, loading])

  useEffect(() => {
    const m = map.current
    if (!m || !follow) return
    const v = vans.find((x) => x.vehicle_id === follow)
    if (v) m.easeTo({ center: [v.lon, v.lat], duration: 900 })
  }, [follow, vans])

  // points
  useEffect(() => {
    const m = map.current
    if (!m) return
    for (const mk of pins.current.values()) mk.remove()
    pins.current.clear()
    for (const p of points) {
      const d = document.createElement('div')
      d.className = `pin ${p.kind} ${p.tone || ''}`
      if (p.onClick) d.addEventListener('click', p.onClick)
      d.title = p.label || p.id
      const mk = new maplibregl.Marker({ element: d }).setLngLat([p.lon, p.lat])
      if (p.label) mk.setPopup(new maplibregl.Popup({ offset: 12, closeButton: false }).setText(p.label))
      mk.addTo(m)
      pins.current.set(p.id, mk)
    }
  }, [points])

  // lines: one geojson source per line id
  useEffect(() => {
    const apply = () => {
      const m = map.current
      if (!m || !ready.current) return
      const style = m.getStyle()
      const keep = new Set(lines.map((l) => `fp-${l.id}`))
      for (const layer of style.layers || []) if (layer.id.startsWith('fp-') && !keep.has(layer.id)) m.removeLayer(layer.id)
      for (const src of Object.keys(style.sources || {})) if (src.startsWith('fp-') && !keep.has(src)) m.removeSource(src)
      for (const l of lines) {
        const id = `fp-${l.id}`
        const data = { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: l.coords } }
        const src = m.getSource(id) as maplibregl.GeoJSONSource | undefined
        if (src) src.setData(data)
        else {
          m.addSource(id, { type: 'geojson', data })
          m.addLayer({ id, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': l.color, 'line-width': l.width ?? 4, 'line-opacity': l.opacity ?? 0.9, ...(l.dashed ? { 'line-dasharray': [1.5, 1.5] } : {}) } })
        }
        m.setPaintProperty(id, 'line-color', l.color)
        m.setPaintProperty(id, 'line-opacity', l.opacity ?? 0.9)
        m.setPaintProperty(id, 'line-width', l.width ?? 4)
      }
    }
    pending.current = apply
    apply()
  }, [lines])

  useEffect(() => {
    const m = map.current
    if (!m || !fit || fit.length < 2) return
    const b = fit.reduce((acc, c) => acc.extend(c), new maplibregl.LngLatBounds(fit[0], fit[0]))
    const go = () => m.fitBounds(b as LngLatBoundsLike, { padding: { top: 60, bottom: 60, left: 60, right: 60 }, duration: 1100, maxZoom: 15 })
    if (ready.current) go()
    else m.once('load', go)
  }, [JSON.stringify(fit?.[0]), JSON.stringify(fit?.at(-1)), fit?.length, loading])

  return <div ref={el} className={`map map-${theme} ${loading ? '' : 'ready'}`}>{loading && <div className="map-loading" role="status"><span className="skel" />Loading live map…</div>}</div>
}
