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

/** Basemaps the operator can switch between on any map. Satellite: Esri World Imagery (free tiles, attribution kept). */
export type Basemap = 'night' | 'satellite' | 'day'
const SATELLITE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    sat: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19,
      attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' },
  },
  layers: [{ id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-saturation': -0.35, 'raster-brightness-max': 0.78, 'raster-contrast': 0.08 } }],
}
const styleFor = (b: Basemap): string | maplibregl.StyleSpecification => (b === 'satellite' ? SATELLITE : b === 'day' ? STYLES.street : STYLES.dark)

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

// Top-down delivery van (nose up). The nose bar carries the state colour; the body stays van-white like the real fleet.
const VAN_SVG = `<svg width="12" height="20" viewBox="0 0 20 34" aria-hidden="true"><rect x="1.6" y="1.6" width="16.8" height="30.8" rx="4.6" fill="#eef0ee" stroke="#0a0d10" stroke-width="1.6"/><rect x="3.6" y="5.2" width="12.8" height="6.2" rx="2" fill="#26303a"/><rect x="4.2" y="13.2" width="11.6" height="16.4" rx="1.6" fill="#d6dad8"/><line x1="10" y1="14.5" x2="10" y2="28.5" stroke="#c3c8c5" stroke-width="0.8"/><rect x="3.4" y="2.4" width="13.2" height="2.2" rx="1" fill="currentColor"/><rect x="0.2" y="9" width="2" height="2.6" rx="0.8" fill="#0a0d10"/><rect x="17.8" y="9" width="2" height="2.6" rx="0.8" fill="#0a0d10"/></svg>`

/** Atmosphere for pitched views: graphite sky and horizon fog at night, a pale haze by day. */
function addSky(m: MLMap, b: Basemap) {
  try {
    (m as any).setSky(b === 'day'
      ? { 'sky-color': '#cfd9e2', 'horizon-color': '#eef2f4', 'fog-color': '#eef2f4', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.7 }
      : { 'sky-color': '#0a0d10', 'horizon-color': '#1b232b', 'fog-color': '#0c1014', 'sky-horizon-blend': 0.55, 'horizon-fog-blend': 0.65, 'fog-ground-blend': 0.55 })
  } catch { /* style without sky support */ }
}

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
  const tweens = useRef(new Map<string, number>())
  const info = useRef(new Map<string, Van>())
  const hoverPop = useRef<maplibregl.Popup | null>(null)
  const pending = useRef<() => void>(() => {})
  const [loading, setLoading] = useState(true)
  const [basemap, setBasemap] = useState<Basemap>(theme === 'dark' ? 'night' : 'day')
  const [is3d, setIs3d] = useState(pitch > 20)
  const base = useRef(basemap)
  base.current = basemap
  useTwin(map, !loading, vans, twin)

  useEffect(() => {
    const m = new maplibregl.Map({ container: el.current!, style: styleFor(base.current), center, zoom, pitch, maxPitch: 72,
      attributionControl: { compact: true }, canvasContextAttributes: { antialias: true } } as any)
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right')
    m.addControl(new maplibregl.FullscreenControl(), 'top-right')
    m.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right')
    // every style load (first load and each basemap switch) re-applies the palette, buildings, sky and our layers
    m.on('style.load', () => {
      const b = base.current
      if (b === 'night') { applyDark(m); addBuildings(m) }
      if (b === 'day') addBuildings(m)
      addSky(m, b)
      setLoading(false); ready.current = true; pending.current()
    })
    // keep van glyphs pointing along the true road heading when the map itself is rotated
    m.on('rotate', () => {
      const b = m.getBearing()
      for (const [id, mk] of markers.current) {
        const svg = mk.getElement().querySelector('svg') as SVGElement | null
        if (svg) svg.style.transform = `rotate(${(headings.current.get(id) ?? 0) - b}deg)`
      }
    })
    m.on('pitchend', () => setIs3d(m.getPitch() > 20))
    // labels: always for flagged and selected vans; for every van only when zoomed in close enough to read them
    const near = () => el.current?.classList.toggle('z-near', m.getZoom() >= 13.4)
    m.on('zoomend', near)
    near()
    m.on('load', () => {
      ready.current = true
      pending.current()
    })
    map.current = m
    if (import.meta.env.DEV) (window as any).__fpMap = m
    return () => {
      for (const id of tweens.current.values()) cancelAnimationFrame(id)
      m.remove()
      map.current = null
      ready.current = false
      markers.current.clear()
      pins.current.clear()
    }
  }, [theme])

  const switchBase = (b: Basemap) => {
    const m = map.current
    if (!m || b === basemap) return
    base.current = b
    setBasemap(b)
    ready.current = false
    m.setStyle(styleFor(b) as any)
  }
  const toggle3d = () => {
    const m = map.current
    if (!m) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    m.easeTo({ pitch: is3d ? 0 : 60, bearing: is3d ? 0 : m.getBearing() - 20, duration: reduce ? 0 : 900 })
    setIs3d(!is3d)
  }

  // vans: DOM markers with a top-down van glyph that glide between fixes instead of jumping
  useEffect(() => {
    const m = map.current
    if (!m) return
    const seen = new Set<string>()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    for (const v of vans) {
      seen.add(v.vehicle_id)
      info.current.set(v.vehicle_id, v)
      let mk = markers.current.get(v.vehicle_id)
      if (!mk) {
        // MapLibre positions markers with a transform on the OUTER element; all visual scaling lives on the inner .van
        const wrap = document.createElement('div')
        wrap.className = 'van-anchor'
        wrap.innerHTML = `<div class="van">${VAN_SVG}<span class="van-label">${v.vehicle_id}</span></div>`
        wrap.addEventListener('click', () => onSelect?.(v.vehicle_id))
        const id = v.vehicle_id
        wrap.addEventListener('mouseenter', () => {
          const x = info.current.get(id), cur = markers.current.get(id)
          if (!x || !cur || !map.current) return
          const state = x.tone === 'urgent' ? 'urgent review' : x.tone === 'high' ? 'high risk' : x.tone === 'monitor' ? 'monitor' : 'routine'
          hoverPop.current?.remove()
          hoverPop.current = new maplibregl.Popup({ offset: 20, closeButton: false, closeOnClick: false, className: 'fp-pop' })
            .setLngLat(cur.getLngLat())
            .setHTML(`<b>${x.vehicle_id}</b><span>${x.trip_id ? `on ${x.trip_id}` : 'idle'}</span><dl><div><dt>Speed</dt><dd>${x.speed_kph != null ? Math.round(x.speed_kph) : '--'} km/h</dd></div><div><dt>Risk</dt><dd>${x.risk != null ? Math.round(x.risk) : '--'}</dd></div><div><dt>State</dt><dd>${state}</dd></div></dl>`)
            .addTo(map.current)
        })
        wrap.addEventListener('mouseleave', () => { hoverPop.current?.remove(); hoverPop.current = null })
        mk = new maplibregl.Marker({ element: wrap }).setLngLat([v.lon, v.lat]).addTo(m)
        markers.current.set(v.vehicle_id, mk)
      } else {
        const from = mk.getLngLat(), to = { lng: v.lon, lat: v.lat }
        const jump = Math.abs(from.lng - to.lng) + Math.abs(from.lat - to.lat)
        cancelAnimationFrame(tweens.current.get(v.vehicle_id) ?? 0)
        if (reduce || jump < 1e-7 || jump > 0.05) mk.setLngLat([v.lon, v.lat])
        else {
          const t0 = performance.now(), dur = 1400, mkr = mk, vid = v.vehicle_id
          const step = (t: number) => {
            const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3)
            mkr.setLngLat([from.lng + (to.lng - from.lng) * e, from.lat + (to.lat - from.lat) * e])
            if (k < 1) tweens.current.set(vid, requestAnimationFrame(step))
          }
          tweens.current.set(vid, requestAnimationFrame(step))
        }
      }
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
    if (!m || loading || basemap === 'satellite') return
    const apply = () => { try { m.setLight(lightFor(sunAt ? new Date(sunAt) : new Date()).light) } catch { /* style not ready */ } }
    apply()
    const id = setInterval(apply, 60000)
    return () => clearInterval(id)
  }, [loading, basemap, sunAt?.slice(0, 15)])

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
      if (p.label) mk.setPopup(new maplibregl.Popup({ offset: 12, closeButton: false, className: 'fp-pop' }).setText(p.label))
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
      const keep = new Set(lines.flatMap((l) => [`fp-${l.id}`, `fp-${l.id}-case`]))
      for (const layer of style.layers || []) if (layer.id.startsWith('fp-') && !keep.has(layer.id)) m.removeLayer(layer.id)
      for (const src of Object.keys(style.sources || {})) if (src.startsWith('fp-') && !keep.has(src)) m.removeSource(src)
      for (const l of lines) {
        const id = `fp-${l.id}`
        const data = { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: l.coords } }
        const src = m.getSource(id) as maplibregl.GeoJSONSource | undefined
        if (src) src.setData(data)
        else {
          m.addSource(id, { type: 'geojson', data })
          // dark casing under every route so it reads on night, satellite and day basemaps alike
          m.addLayer({ id: `${id}-case`, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#0a0d10', 'line-width': (l.width ?? 4) + 3, 'line-opacity': 0.55, 'line-blur': 0.5 } })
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

  return (
    <div className={`map-shell bm-${basemap}`}>
      <div ref={el} className={`map map-${theme} ${loading ? '' : 'ready'}`}>{loading && <div className="map-loading" role="status"><span className="skel" />Loading live map…</div>}</div>
      <div className="map-tools" role="group" aria-label="Map view">
        <div className="seg">
          {(['night', 'satellite', 'day'] as Basemap[]).map((b) => (
            <button key={b} className={basemap === b ? 'on' : ''} onClick={() => switchBase(b)} aria-pressed={basemap === b}>{b === 'night' ? 'Night' : b === 'satellite' ? 'Satellite' : 'Day'}</button>
          ))}
        </div>
        <button className={`map-3d ${is3d ? 'on' : ''}`} onClick={toggle3d} aria-pressed={is3d}>3D</button>
      </div>
    </div>
  )
}
