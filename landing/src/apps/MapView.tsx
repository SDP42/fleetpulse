// MapLibre map with live vans (heading-rotated), route lines, hotspots and points. Keyless OpenFreeMap styles.
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { LngLatBoundsLike, Map as MLMap } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

maplibregl.setWorkerUrl(workerUrl)
import { useEffect, useRef, useState } from 'react'

export type Van = { vehicle_id: string; lat: number; lon: number; heading: number | null; tone?: string; speed_kph?: number; trip_id?: string | null }
export type Line = { id: string; coords: [number, number][]; color: string; width?: number; dashed?: boolean; opacity?: number }
export type Point = { id: string; lat: number; lon: number; kind: 'drop' | 'flood' | 'charger' | 'bay' | 'start' | 'issue'; label?: string; tone?: string; onClick?: () => void }

const STYLES = { dark: 'https://tiles.openfreemap.org/styles/positron', light: 'https://tiles.openfreemap.org/styles/positron', street: 'https://tiles.openfreemap.org/styles/liberty' }

// Dark basemap = OpenFreeMap positron with every colour re-mapped (lightness inverted, cool tint).
// Done on the style itself, not a CSS filter, so our route lines and markers keep their true colours.
const ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
function darken(c: string): string {
  if (!ctx) return c
  ctx.fillStyle = '#000'
  ctx.fillStyle = c
  const v = ctx.fillStyle as string
  let r: number, g: number, b: number, a = 1
  if (v.startsWith('#')) { r = parseInt(v.slice(1, 3), 16); g = parseInt(v.slice(3, 5), 16); b = parseInt(v.slice(5, 7), 16) }
  else { const m = v.match(/[\d.]+/g); if (!m) return c; [r, g, b] = m.slice(0, 3).map(Number); a = m[3] != null ? +m[3] : 1 }
  const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  const L = 0.06 + (1 - l) * 0.62 // light land -> deep slate, dark text -> light
  const mix = (base: number) => Math.round(Math.min(255, Math.max(0, base * L * 255)))
  return `rgba(${mix(0.86)},${mix(0.95)},${mix(1.08)},${a})`
}
function mapColors(v: any): any {
  if (typeof v === 'string') return /^(#|rgb|hsl)/.test(v) ? darken(v) : v
  if (Array.isArray(v)) return v.map(mapColors)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapColors(x)]))
  return v
}
const COLOR_PROPS = ['background-color', 'fill-color', 'fill-outline-color', 'line-color', 'text-color', 'text-halo-color', 'fill-extrusion-color', 'circle-color']
function applyDark(m: MLMap) {
  for (const layer of m.getStyle().layers ?? []) {
    if (layer.id.startsWith('fp-')) continue
    for (const p of COLOR_PROPS) {
      const val = (layer as any).paint?.[p]
      if (val != null) try { m.setPaintProperty(layer.id, p, mapColors(val)) } catch { /* expression we can't map: leave it */ }
    }
  }
}

const ARROW = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l7 19-7-4-7 4z"/></svg>`

export function MapView({ theme = 'dark', vans = [], lines = [], points = [], selected, onSelect, fit, center = [72.88, 19.08], zoom = 11.3, pitch = 0, follow }: {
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
}) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<MLMap | null>(null)
  const ready = useRef(false)
  const markers = useRef(new Map<string, maplibregl.Marker>())
  const pins = useRef(new Map<string, maplibregl.Marker>())
  const headings = useRef(new Map<string, number>())
  const pending = useRef<() => void>(() => {})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const m = new maplibregl.Map({ container: el.current!, style: STYLES[theme], center, zoom, pitch, attributionControl: { compact: true } })
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right')
    if (theme === 'dark') m.once('style.load', () => applyDark(m))
    // keep van arrows pointing along the true road heading when the map itself is rotated
    m.on('rotate', () => {
      const b = m.getBearing()
      for (const [id, mk] of markers.current) {
        const svg = mk.getElement().querySelector('svg') as SVGElement | null
        if (svg) svg.style.transform = `rotate(${(headings.current.get(id) ?? 0) - b}deg)`
      }
    })
    m.on('load', () => {
      setLoading(false)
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
        const d = document.createElement('div')
        d.className = 'van'
        d.innerHTML = `${ARROW}<span class="van-label">${v.vehicle_id}</span>`
        d.addEventListener('click', () => onSelect?.(v.vehicle_id))
        mk = new maplibregl.Marker({ element: d }).setLngLat([v.lon, v.lat]).addTo(m)
        markers.current.set(v.vehicle_id, mk)
      }
      mk.setLngLat([v.lon, v.lat])
      const d = mk.getElement()
      d.className = `van ${v.tone || ''} ${selected === v.vehicle_id ? 'sel' : ''} ${v.trip_id === null && !v.tone && selected !== v.vehicle_id ? 'idle' : ''}`
      d.setAttribute('aria-label', `${v.vehicle_id}${v.speed_kph != null ? `, ${Math.round(v.speed_kph)} km/h` : ''}`)
      const svg = d.querySelector('svg') as SVGElement | null
      headings.current.set(v.vehicle_id, v.heading ?? 0)
      if (svg) svg.style.transform = `rotate(${(v.heading ?? 0) - m.getBearing()}deg)`
      svg?.setAttribute('color', selected === v.vehicle_id ? 'var(--sel)' : v.tone === 'urgent' ? 'var(--crit)' : v.tone === 'high' ? 'var(--warn)' : 'var(--live)')
    }
    for (const [id, mk] of markers.current) if (!seen.has(id)) (mk.remove(), markers.current.delete(id))
  }, [vans, selected, onSelect])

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
  }, [JSON.stringify(fit?.[0]), JSON.stringify(fit?.at(-1)), fit?.length])

  return <div ref={el} className={`map map-${theme}`}>{loading && <div className="map-loading" role="status"><span className="skel" />Loading live map…</div>}</div>
}
