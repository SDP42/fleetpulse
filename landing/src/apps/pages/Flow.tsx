// /flow: the whole stream system as one live instrument. Sources → input topics → Condense transforms → output
// topics → consumers (the control room, seven partner consumer groups, and the two downstream transforms that write
// back). Layout is computed in real screen pixels so text stays at reading size; edges carry records as moving
// particles whose count and speed follow the measured rate; "Follow a record" walks one event's real path hop by hop.
import { Cpu, Download, Maximize2, Minus, Pause, Play, Plus, Radio, Route, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Shell } from '../Shell'
import { usePoll } from '../api'
import { StateRibbon } from '../kit'
import { monotonePath, Spark } from '../ui'
import './streamops.css'

type Kind = 'src' | 'topic' | 'tf' | 'sink' | 'partners'
type N = { id: string; kind: Kind; col: number; label: string; sub?: string; x: number; y: number; w: number; h: number }
type E = { id: string; from: string; to: string; topic: string; back?: boolean; sy?: number; ty?: number }

const COLS = [
  { key: 'src', title: 'Sources', w: 196 },
  { key: 'in', title: 'Input topics', w: 166 },
  { key: 'tf', title: 'Condense transforms', w: 236 },
  { key: 'out', title: 'Output topics', w: 166 },
  { key: 'use', title: 'Consumers', w: 236 },
]
const TOP = 52, BOTTOM = 42, PAD = 28, BAR = 46 // BAR: the toolbar strip at the top of the canvas; the graph lays out below it
const RUNTIME_LABEL: Record<string, string> = { condense: 'CONDENSE', 'kafka-runner': 'KAFKA RUNNER', 'in-process': 'IN-PROCESS' }
const STAGE_NAMES: Record<string, string> = { A: 'ingest', B: 'validate', C: 'enrich', D: 'window', E: 'risk', F: 'route' }

const topicTone = (t: string) =>
  t.startsWith('raw.') ? '#7aa7d6' : t === 'alerts.v1' ? '#f0524f' : t === 'rejected.v1' ? '#f2a93b' : t === 'workflow.v1' ? '#e05ad6' : t === 'ml.v1' ? '#d68fb4' : '#c9d0d5'

// --------------------------------------------------------------------------------------------- record traces
type Trace = { id: string; title: string; hops: { node: string; text: string }[] }
const TRACES: Trace[] = [
  {
    id: 'risk', title: 'Van reading → risk alert → sealed',
    hops: [
      { node: 'src:generator', text: 'A van publishes GPS, speed and battery to raw.vehicle.v1, keyed by vehicle so its readings stay in order.' },
      { node: 'topic:raw.vehicle.v1', text: 'Kafka holds the record; fleetpulse-processor reads it in its own consumer group.' },
      { node: 'tf:fleetpulse-processor', text: 'Stage B validates the schema, C joins the trip, D windows the last readings, E scores the risk R from 0 to 100, F picks the topic.' },
      { node: 'topic:alerts.v1', text: 'R crossed the threshold with a changed cause, so an explained alert is written. Unchanged scores are suppressed.' },
      { node: 'tf:fleetpulse-notary', text: 'The notary hashes the alert into the next Merkle checkpoint, chained to the one before it.' },
      { node: 'topic:state.v1', text: 'The ledger.checkpoint record lands on state.v1 so anyone can re-verify it later.' },
      { node: 'sink:app', text: 'The control room projector pushes the alert and the seal to every open screen over WebSocket.' },
    ],
  },
  {
    id: 'partner', title: 'Customer reschedule → partner',
    hops: [
      { node: 'src:apps', text: 'A customer moves their delivery window in the tracking app; the request lands on raw.ops.v1.' },
      { node: 'topic:raw.ops.v1', text: 'Same topic as driver reports and partner replies; the event_type tells them apart.' },
      { node: 'tf:fleetpulse-processor', text: 'The processor checks the new window against the route and turns it into a workflow request.' },
      { node: 'topic:workflow.v1', text: 'One topic carries every cross-company request; each partner filters for its own party.' },
      { node: 'sink:partners', text: 'The merchant sandbox reads it in its own consumer group and replies on raw.ops.v1, closing the loop.' },
    ],
  },
  {
    id: 'quality', title: 'Malformed record → data-quality alert',
    hops: [
      { node: 'src:probe', text: 'The Condense Data Simulator sends a reading with a missing field.' },
      { node: 'topic:raw.vehicle.v1', text: 'Bad records travel the same topic as good ones; nothing is dropped silently.' },
      { node: 'tf:fleetpulse-processor', text: 'Stage B rejects it with an error code and the payload shape.' },
      { node: 'topic:rejected.v1', text: 'The dead-letter topic keeps the original event id so it can be replayed after a fix.' },
      { node: 'tf:fleetpulse-quality', text: 'fleetpulse-quality spots a new failure pattern for this source and scores its health.' },
      { node: 'topic:alerts.v1', text: 'A quality.drift alert goes out once per new pattern, not once per bad record.' },
      { node: 'sink:app', text: 'The /quality page and the control room show which source broke and how.' },
    ],
  },
  {
    id: 'flood', title: 'Rain forecast → flood warning',
    hops: [
      { node: 'src:meteo', text: 'Live Open-Meteo rain and tide readings are published to raw.context.v1.' },
      { node: 'topic:raw.context.v1', text: 'Context records are few but change what every van nearby should do.' },
      { node: 'tf:pulse-city', text: 'pulse-city joins rain with van positions and low-lying roads.' },
      { node: 'topic:alerts.v1', text: 'A flood.risk alert names the vans and the roads to avoid.' },
      { node: 'sink:app', text: 'Dispatch sees it on the map and can reroute before the road closes.' },
    ],
  },
]

// --------------------------------------------------------------------------------------------- layout
function layout(t: any, W: number, H: number) {
  const topics: any[] = t.topics ?? []
  const tfs: any[] = t.transforms ?? []
  const primary = tfs.filter((x) => x.inputs.some((i: string) => i.startsWith('raw.')))
  const downstream = tfs.filter((x) => !x.inputs.some((i: string) => i.startsWith('raw.')))
  const sinks: any[] = t.sinks ?? []
  const partners = sinks.filter((s) => s.id !== 'sink:app')
  const order = ['state.v1', 'alerts.v1', 'workflow.v1', 'rejected.v1', 'ml.v1']
  const outs = topics.filter((x) => !x.name.startsWith('raw.')).sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
  const raws = ['raw.vehicle.v1', 'raw.ops.v1', 'raw.infra.v1', 'raw.context.v1'].map((n) => topics.find((x) => x.name === n)).filter(Boolean)

  const cols: { id: string; kind: Kind; label: string; sub?: string; h: number }[][] = [
    (t.sources ?? []).map((s: any) => ({ id: s.id, kind: 'src', label: s.label, sub: s.sub, h: 54 })),
    raws.map((x: any) => ({ id: x.id, kind: 'topic', label: x.name, h: 54 })),
    primary.map((x: any) => ({ id: x.id, kind: 'tf', label: x.label, h: x.metrics?.stages ? 156 : 112 })),
    outs.map((x: any) => ({ id: x.id, kind: 'topic', label: x.name, h: 54 })),
    [
      ...sinks.filter((s) => s.id === 'sink:app').map((s) => ({ id: s.id, kind: 'sink' as Kind, label: s.label, sub: s.sub, h: 58 })),
      { id: 'sink:partners', kind: 'partners' as Kind, label: 'Partner consumer groups', sub: `${partners.length} sandbox companies`, h: 30 + partners.length * 16 },
      ...downstream.map((x: any) => ({ id: x.id, kind: 'tf' as Kind, label: x.label, h: 90 })),
    ],
  ]
  const sumW = COLS.reduce((a, c) => a + c.w, 0)
  const need = Math.max(...cols.map((c) => c.reduce((a, n) => a + n.h, 0) + (c.length - 1) * 12))
  const kk = Math.min(1, H / (TOP + need + BOTTOM))
  W = W / kk; H = H / kk
  const gap = Math.max(70, (W - PAD * 2 - sumW) / (COLS.length - 1))
  const width = Math.max(W, PAD * 2 + sumW + gap * (COLS.length - 1))
  const height = Math.max(H, TOP + need + BOTTOM)
  const avail = height - TOP - BOTTOM
  const nodes: N[] = []
  let x = PAD + (width - (PAD * 2 + sumW + gap * (COLS.length - 1))) / 2
  cols.forEach((c, ci) => {
    const used = c.reduce((a, n) => a + n.h, 0)
    const g = c.length > 1 ? Math.min(34, Math.max(12, (avail - used) / (c.length - 1))) : 0
    let y = TOP + (avail - used - g * (c.length - 1)) / 2
    for (const n of c) { nodes.push({ ...n, col: ci, x, y, w: COLS[ci].w }); y += n.h + g }
    x += COLS[ci].w + gap
  })
  const colX = COLS.map((_, i) => nodes.find((n) => n.col === i)?.x ?? 0)

  const tid = (name: string) => `topic:${name}`
  const edges: E[] = []
  for (const s of t.sources ?? []) for (const o of s.out) edges.push({ id: `${s.id}>${o}`, from: s.id, to: tid(o), topic: o })
  for (const tf of primary) {
    for (const i of tf.inputs) edges.push({ id: `${i}>${tf.id}`, from: tid(i), to: tf.id, topic: i })
    for (const o of tf.outputs) edges.push({ id: `${tf.id}>${o}`, from: tf.id, to: tid(o), topic: o })
  }
  for (const tf of downstream) {
    for (const i of tf.inputs) edges.push({ id: `${i}>${tf.id}`, from: tid(i), to: tf.id, topic: i })
    for (const o of tf.outputs) edges.push({ id: `${tf.id}>${o}`, from: tf.id, to: tid(o), topic: o, back: true })
  }
  for (const i of sinks.find((s) => s.id === 'sink:app')?.in ?? []) edges.push({ id: `${i}>sink:app`, from: tid(i), to: 'sink:app', topic: i })
  if (partners.length) edges.push({ id: 'workflow.v1>sink:partners', from: tid('workflow.v1'), to: 'sink:partners', topic: 'workflow.v1' })
  if (topics.some((x) => x.name === 'ml.v1')) edges.push({ id: 'sink:app>ml.v1', from: 'sink:app', to: tid('ml.v1'), topic: 'ml.v1', back: true })

  // ports: spread each node's outgoing and incoming edges down its edge, ordered by the other end, so bundles fan out
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const spread = (list: E[], key: 'sy' | 'ty', end: 'from' | 'to', other: 'from' | 'to') => {
    const groups = new Map<string, E[]>()
    for (const e of list) groups.set(e[end], [...(groups.get(e[end]) ?? []), e])
    for (const [id, es] of groups) {
      const n = byId.get(id)
      if (!n) continue
      es.sort((a, b) => (byId.get(a[other])?.y ?? 0) - (byId.get(b[other])?.y ?? 0))
      const lo = n.kind === 'tf' ? 0.3 : 0.32, hi = n.kind === 'tf' ? 0.82 : 0.68
      es.forEach((e, i) => { e[key] = n.y + n.h * (es.length === 1 ? 0.5 : lo + ((hi - lo) * i) / (es.length - 1)) })
    }
  }
  spread(edges.filter((e) => !e.back), 'sy', 'from', 'to')
  spread(edges.filter((e) => !e.back), 'ty', 'to', 'from')
  spread(edges.filter((e) => e.back), 'sy', 'from', 'to')
  spread(edges.filter((e) => e.back), 'ty', 'to', 'from')
  return { nodes, edges, width, height, colX, byId }
}

function edgePath(e: E, a: N, b: N) {
  if (e.back) { // writes back: leave the producer's left side, arrive on the topic's right side, below the forward bundle
    const sx = a.x, sy = e.sy ?? a.y + a.h / 2, tx = b.x + b.w, ty = e.ty ?? b.y + b.h / 2
    const dx = Math.max(36, (sx - tx) * 0.45)
    return `M${sx},${sy} C${sx - dx},${sy} ${tx + dx},${ty} ${tx},${ty}`
  }
  const sx = a.x + a.w, sy = e.sy ?? a.y + a.h / 2, tx = b.x, ty = e.ty ?? b.y + b.h / 2
  const dx = Math.max(30, (tx - sx) * 0.5)
  return `M${sx},${sy} C${sx + dx},${sy} ${tx - dx},${ty} ${tx},${ty}`
}

const fmtRate = (r: number) => (r >= 100 ? r.toFixed(0) : r >= 10 ? r.toFixed(1) : r.toFixed(2))
const fmtN = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : n.toLocaleString('en-IN'))
const quant = (s: number) => Math.round(s * 4) / 4

// --------------------------------------------------------------------------------------------- page
export default function Flow() {
  const { data: topo } = usePoll<any>('/api/pipeline/topology', 2000)
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 1100, h: 520 })
  const [sel, setSel] = useState<string | null>('tf:fleetpulse-processor')
  const [hover, setHover] = useState<string | null>(null)
  const [view, setView] = useState({ x: 0, y: 0, k: 1 })
  const [params] = useSearchParams()
  const [trace, setTrace] = useState<Trace | null>(() => TRACES.find((t) => t.id === params.get('trace')) ?? null)
  const [hop, setHop] = useState(0)
  const [playing, setPlaying] = useState(true)
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null)
  const prevCounters = useRef<{ at: number; c: Record<string, Record<string, number>> } | null>(null)
  const [tfRates, setTfRates] = useState<Record<string, Record<string, number>>>({})
  const reduce = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, [])

  useEffect(() => {
    const el = box
    if (!el) return
    // measure now and once the grid has settled: hidden tabs and headless captures defer ResizeObserver callbacks
    const measure = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }))
    measure()
    const late = setTimeout(measure, 350)
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => { ro.disconnect(); clearTimeout(late) }
  }, [box])

  // transform counter rates (each transform publishes cumulative counters; diff them between polls)
  useEffect(() => {
    if (!topo) return
    const c: Record<string, Record<string, number>> = Object.fromEntries(topo.transforms.map((t: any) => [t.id, t.metrics?.counters ?? {}]))
    const p = prevCounters.current
    if (p) {
      const dt = Math.max(0.5, topo.at - p.at)
      setTfRates(Object.fromEntries(Object.entries(c).map(([id, cs]) => [id, Object.fromEntries(Object.entries(cs).map(([k, v]) => [k, Math.max(0, (v - (p.c[id]?.[k] ?? v)) / dt)]))])))
    }
    prevCounters.current = { at: topo.at, c }
  }, [topo?.at])

  const shapeKey = topo ? JSON.stringify([topo.sources.map((s: any) => s.id), topo.transforms.map((t: any) => [t.id, !!t.metrics?.stages]), topo.topics.map((t: any) => t.name), topo.sinks.map((s: any) => s.id), size]) : null
  const g = useMemo(() => (topo ? layout(topo, size.w, size.h - BAR) : null), [shapeKey])
  const rates: Record<string, number> = topo?.rates?.topics ?? {}
  const history: any[] = topo?.rates?.history ?? []
  const topicHist = (name: string) => history.slice(-40).map((h) => h.topics[name] ?? 0)

  const fit = () => {
    if (!g) return
    const k = Math.min(1, size.w / g.width, (size.h - BAR) / g.height)
    setView({ k, x: (size.w - g.width * k) / 2, y: BAR + (size.h - BAR - g.height * k) / 2 })
  }
  useEffect(() => { fit() }, [g])
  useEffect(() => {
    const el = box
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top
      setView((v) => {
        const k = Math.min(2.4, Math.max(0.35, v.k * Math.exp(-e.deltaY * 0.0015)))
        return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k }
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [box])
  const down = (e: RPE) => { if ((e.target as Element).closest('[data-node],[data-ui]')) return; drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; (e.currentTarget as Element).setPointerCapture(e.pointerId) }
  const move = (e: RPE) => { const d = drag.current; if (d) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y })) }
  const up = () => { drag.current = null }
  const zoom = (f: number) => setView((v) => { const cx = size.w / 2, cy = size.h / 2; const k = Math.min(2.4, Math.max(0.35, v.k * f)); return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k } })

  // trace playback
  useEffect(() => {
    if (!trace || !playing) return
    const id = setInterval(() => setHop((h) => (h + 1) % trace.hops.length), 2600)
    return () => clearInterval(id)
  }, [trace, playing])
  const startTrace = (t: Trace) => { setTrace(t); setHop(0); setPlaying(true); setSel(null) }
  const stopTrace = () => { setTrace(null); setSel('tf:fleetpulse-processor') }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setTrace(null) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const traceEdges = useMemo(() => {
    if (!trace || !g) return null
    const ids: string[] = []
    for (let i = 0; i < trace.hops.length - 1; i++) {
      const a = trace.hops[i].node, b = trace.hops[i + 1].node
      const e = g.edges.find((x) => x.from === a && x.to === b)
      if (e) ids.push(e.id)
    }
    return ids
  }, [trace, g])
  const lit = useMemo(() => {
    if (!g) return null
    if (trace) return new Set<string>([...trace.hops.map((h) => h.node), ...(traceEdges ?? [])])
    if (!hover) return null
    const s = new Set<string>([hover])
    for (const e of g.edges) if (e.from === hover || e.to === hover) { s.add(e.id); s.add(e.from); s.add(e.to) }
    return s
  }, [hover, g, trace, traceEdges])
  const activeEdge = trace && traceEdges && hop > 0 ? traceEdges[hop - 1] : null
  const activeNode = trace ? trace.hops[hop].node : null

  const exportPng = () => {
    if (!svg.current || !g) return
    const head = 64
    const clone = svg.current.cloneNode(true) as SVGSVGElement
    clone.querySelector('g[data-viewport]')?.setAttribute('transform', `translate(0,${head})`)
    clone.querySelectorAll('animateMotion').forEach((n) => n.parentElement?.remove())
    clone.setAttribute('viewBox', `0 0 ${g.width} ${g.height + head}`)
    clone.setAttribute('width', String(g.width * 2)); clone.setAttribute('height', String((g.height + head) * 2))
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    title.innerHTML = `<text x="${PAD}" y="34" fill="#e6e9e4" font-family="Barlow, sans-serif" font-weight="600" font-size="20">FleetPulse · stream topology on Condense</text>
      <text x="${PAD}" y="54" fill="#9aa2a9" font-family="B612, monospace" font-size="12">${topo.prefix}* · ${topo.transforms.length} transforms · ${topo.budget.topics_used}/${topo.budget.topics_cap} topics · ${topo.budget.connectors_deployed ?? '?'}/${topo.budget.connectors_cap} connectors · ${new Date().toLocaleString('en-IN')}</text>`
    clone.insertBefore(title, clone.querySelector('g[data-viewport]'))
    const src = new XMLSerializer().serializeToString(clone)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = g.width * 2; c.height = (g.height + head) * 2
      const x = c.getContext('2d')!; x.fillStyle = '#0a0d10'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0)
      const a = document.createElement('a'); a.download = 'fleetpulse-pipeline.png'; a.href = c.toDataURL('image/png'); a.click()
    }
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src)
  }

  // headline figures
  const sum = (pred: (k: string) => boolean) => Object.entries(rates).filter(([k]) => pred(k)).reduce((a, [, v]) => a + v, 0)
  const inRate = sum((k) => k.startsWith('raw.'))
  const outRate = sum((k) => !k.startsWith('raw.'))
  const proc = topo?.transforms.find((t: any) => t.id === 'tf:fleetpulse-processor')
  const pc = proc?.metrics?.counters
  const suppressed = pc && pc.suppressed + pc.out > 0 ? (100 * pc.suppressed) / (pc.suppressed + pc.out) : null
  const dead = topo?.topics.find((t: any) => t.name === 'rejected.v1')?.count ?? null
  const inCondense = topo?.transforms.filter((t: any) => t.runtime === 'condense' && t.state === 'live').length ?? 0
  const liveTf = topo?.transforms.filter((t: any) => t.state === 'live').length ?? 0

  const nodeData = (id: string) => {
    if (!topo) return null
    if (id === 'sink:partners') return { id, label: 'Partner consumer groups', partners: topo.sinks.filter((s: any) => s.id !== 'sink:app') }
    return topo.transforms.find((x: any) => x.id === id) ?? topo.topics.find((x: any) => x.id === id) ?? topo.sources.find((x: any) => x.id === id) ?? topo.sinks.find((x: any) => x.id === id)
  }
  const selData = sel ? nodeData(sel) : null

  return (
    <Shell theme="ops" title="Pipeline canvas">
      <div className="fl">
        <header className="fl-head">
          <div className="fl-title">
            <h1>Pipeline</h1>
            <p className="muted">Every source, Kafka topic, Condense transform and consumer group, live. Moving dots are records; line weight follows the measured rate.</p>
          </div>
          <dl className="fl-kpis">
            <Kpi label="Ingest" value={topo ? fmtRate(inRate) : '--'} unit="rec/s" spark={history.map((h) => Object.entries(h.topics).filter(([k]) => k.startsWith('raw.')).reduce((a, [, v]) => a + (v as number), 0))} tone="#7aa7d6" />
            <Kpi label="Emitted" value={topo ? fmtRate(outRate) : '--'} unit="rec/s" spark={history.map((h) => Object.entries(h.topics).filter(([k]) => !k.startsWith('raw.')).reduce((a, [, v]) => a + (v as number), 0))} tone="#c9d0d5" />
            <Kpi label="Noise suppressed" value={suppressed != null ? suppressed.toFixed(0) : '--'} unit="%" hint="Unchanged risk scores the processor did not re-publish" />
            <Kpi label="Dead-letter" value={dead != null ? fmtN(dead) : '--'} unit="records" tone={dead ? '#f2a93b' : undefined} />
            <Kpi label="Transforms live" value={topo ? `${liveTf}/${topo.transforms.length}` : '--'} unit={inCondense ? `${inCondense} in Condense` : 'in-process'} />
            <Kpi label="Topics" value={topo ? `${topo.budget.topics_used}/${topo.budget.topics_cap}` : '--'} unit={topo ? `${topo.prefix}*` : ''} />
            <Kpi label="Connectors" value={topo?.budget.connectors_deployed != null ? `${topo.budget.connectors_deployed}/${topo.budget.connectors_cap}` : '--'} unit={topo?.budget.connectors_planned != null ? `${topo.budget.connectors_planned} planned` : ''} hint="Deployed Condense connectors against the workspace cap (rulebook §07)" />
          </dl>
        </header>

        <div className="fl-canvas" ref={setBox} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}>
          <div className="fl-traces" data-ui>
            <span className="fl-traces-h"><Route size={13} />Follow a record</span>
            {TRACES.map((t) => (
              <button key={t.id} className={trace?.id === t.id ? 'on' : ''} onClick={() => (trace?.id === t.id ? stopTrace() : startTrace(t))}>{t.title}</button>
            ))}
          </div>
          <div className="fl-tools" data-ui>
            <button onClick={() => zoom(1.2)} aria-label="Zoom in" title="Zoom in"><Plus size={15} /></button>
            <button onClick={() => zoom(1 / 1.2)} aria-label="Zoom out" title="Zoom out"><Minus size={15} /></button>
            <button onClick={fit} aria-label="Fit to view" title="Fit"><Maximize2 size={14} /></button>
            <span />
            <button onClick={exportPng} className="wide"><Download size={14} />Export PNG</button>
          </div>
          {!g && <div className="map-loading"><span className="skel" />Reading the topology…</div>}
          {g && (
            <svg ref={svg} xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" role="img" aria-label="FleetPulse stream topology">
              <defs>
                <pattern id="fl-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#151b20" strokeWidth="1" /></pattern>
                <marker id="fl-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0.5 L7.5,4 L0,7.5" fill="none" stroke="#6b747c" strokeWidth="1.2" /></marker>
              </defs>
              <rect width="100%" height="100%" fill="url(#fl-grid)" />
              <g data-viewport transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
                {/* column bands */}
                {g.colX.map((x, i) => (
                  <g key={i}>
                    <rect x={x - 10} y={TOP - 22} width={COLS[i].w + 20} height={g.height - TOP - BOTTOM + 34} rx={8} fill={i === 2 ? '#10161b' : '#0d1115'} stroke={i === 2 ? '#26313b' : '#161c22'} strokeDasharray={i === 2 ? undefined : '2 4'} />
                    <text x={x} y={TOP - 30} fill={i === 2 ? '#9fb0bf' : '#6b747c'} fontFamily="B612 Mono, monospace" fontSize={10.5} fontWeight={700} letterSpacing="1.6">{COLS[i].title.toUpperCase()}</text>
                  </g>
                ))}
                {/* edges */}
                {g.edges.map((e) => {
                  const a = g.byId.get(e.from), b = g.byId.get(e.to)
                  if (!a || !b) return null
                  const r = rates[e.topic] ?? 0
                  const dim = lit && !lit.has(e.id)
                  const col = topicTone(e.topic)
                  const d = edgePath(e, a, b)
                  const n = r > 0 && !e.back ? Math.min(3, 1 + Math.floor(Math.log2(1 + r))) : 0
                  const dur = quant(Math.max(1.6, 7 / Math.sqrt(1 + r)))
                  const isActive = activeEdge === e.id
                  return (
                    <g key={e.id} opacity={dim ? 0.08 : 1} className="fl-edge">
                      <path d={d} fill="none" stroke={col} strokeOpacity={e.back ? 0.5 : 0.32} strokeWidth={1 + Math.min(4, Math.log2(1 + r))} strokeDasharray={e.back ? '5 4' : undefined} />
                      {!reduce && !trace && Array.from({ length: n }, (_, i) => (
                        <circle key={i} r={2.1} fill={col}>
                          <animateMotion dur={`${dur}s`} begin={`-${((dur * i) / n).toFixed(2)}s`} repeatCount="indefinite" path={d} />
                        </circle>
                      ))}
                      {isActive && !reduce && (
                        <g key={`${e.id}-${hop}`}>
                          <circle r={5} fill="#0a0d10" stroke="#4cc9f0" strokeWidth={2}>
                            <animateMotion dur="1.4s" fill="freeze" path={d} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.4 0 0.2 1" />
                          </circle>
                        </g>
                      )}
                      {isActive && <path d={d} fill="none" stroke="#4cc9f0" strokeWidth={2} strokeOpacity={0.85} />}
                    </g>
                  )
                })}
                {/* nodes */}
                {g.nodes.map((n) => {
                  const d = nodeData(n.id)
                  if (!d) return null
                  const dim = lit && !lit.has(n.id)
                  const on = sel === n.id || activeNode === n.id
                  return (
                    <g key={n.id} data-node transform={`translate(${n.x},${n.y})`} opacity={dim ? 0.25 : 1} className="fl-node"
                      onClick={() => { setSel(n.id); if (trace) { const i = trace.hops.findIndex((h) => h.node === n.id); if (i >= 0) { setHop(i); setPlaying(false) } } }}
                      onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)}>
                      {on && <rect x={-4} y={-4} width={n.w + 8} height={n.h + 8} rx={10} fill="none" stroke="#4cc9f0" strokeWidth={1.5} strokeOpacity={0.9} />}
                      {n.kind === 'tf' ? <TfNode n={n} d={d} r={tfRates[n.id] ?? {}} rates={rates} />
                        : n.kind === 'topic' ? <TopicNode n={n} d={d} rate={rates[d.name] ?? 0} hist={topicHist(d.name)} />
                        : n.kind === 'partners' ? <PartnersNode n={n} d={d} rates={topo.rates?.sinks ?? {}} />
                        : <SrcNode n={n} d={d} rate={n.kind === 'sink' ? sum((k) => (d.in ?? []).includes(k)) : null} />}
                    </g>
                  )
                })}
              </g>
            </svg>
          )}
          <div className="fl-legend" data-ui>
            {[['raw input', '#7aa7d6'], ['state', '#c9d0d5'], ['alerts', '#f0524f'], ['dead-letter', '#f2a93b'], ['workflow', '#e05ad6'], ['ml', '#d68fb4']].map(([l, c]) => <span key={l}><i style={{ background: c }} />{l}</span>)}
            <span><i className="dash" />writes back</span>
            <span className="muted">drag · wheel · click a node</span>
          </div>
        </div>

        <section className="fl-foot">
          <div className="card fl-thru">
            <Throughput history={history} />
          </div>
          <div className="card fl-insp">
            {trace ? (
              <TracePanel trace={trace} hop={hop} playing={playing} label={(id) => nodeData(id)?.label ?? nodeData(id)?.name ?? id} onHop={(i) => { setHop(i); setPlaying(false) }} onPlay={() => setPlaying((p) => !p)} onClose={stopTrace} />
            ) : selData ? (
              <Inspector d={selData} rates={rates} topo={topo} tfRate={tfRates[sel ?? ''] ?? {}} hist={selData.name ? topicHist(selData.name) : []} onClose={() => setSel(null)} />
            ) : (
              <p className="empty">Click any node to inspect it, or pick a record to follow.</p>
            )}
          </div>
        </section>
      </div>
    </Shell>
  )
}

function Kpi({ label, value, unit, spark, tone, hint }: { label: string; value: string; unit?: string; spark?: number[]; tone?: string; hint?: string }) {
  return (
    <div title={hint}>
      <dt>{label}</dt>
      <dd style={tone ? { color: tone } : undefined}>{value}<small>{unit}</small></dd>
      {spark && spark.length > 2 && <span className="fl-kpi-spark"><Spark data={spark.slice(-45)} w={92} h={16} color={tone ?? 'var(--sel)'} fill={false} /></span>}
    </div>
  )
}

// --------------------------------------------------------------------------------------------- node faces
const T = { ui: 'Barlow, sans-serif', num: 'B612, monospace', mono: 'B612 Mono, monospace' }

function SrcNode({ n, d, rate }: { n: N; d: any; rate: number | null }) {
  const sink = n.kind === 'sink'
  return (
    <>
      <rect width={n.w} height={n.h} rx={6} fill={sink ? '#12171c' : '#101418'} stroke="#2a333c" />
      <rect x={0} y={10} width={2.5} height={n.h - 20} rx={1} fill={sink ? '#4cc9f0' : d.condense ? '#9fb0bf' : '#4fd18b'} />
      <text x={13} y={22} fill="#e6e9e4" fontFamily={T.ui} fontWeight={600} fontSize={13.5}>{n.label}</text>
      <text x={13} y={40} fill="#7c858d" fontFamily={T.ui} fontSize={11.5}>{n.sub}</text>
      {d.condense && <><rect x={n.w - 72} y={9} width={62} height={16} rx={2} fill="none" stroke="#9fb0bf" /><text x={n.w - 41} y={20.5} textAnchor="middle" fill="#c3ced8" fontFamily={T.mono} fontWeight={700} fontSize={8.5} letterSpacing="0.8">CONDENSE</text></>}
      {rate != null && <text x={n.w - 12} y={22} textAnchor="end" fill={rate ? '#4fd18b' : '#6b747c'} fontFamily={T.num} fontSize={12}>{fmtRate(rate)}/s</text>}
    </>
  )
}

function TopicNode({ n, d, rate, hist }: { n: N; d: any; rate: number; hist: number[] }) {
  const col = topicTone(d.name)
  const hi = Math.max(0.5, ...hist)
  const x0 = 78, x1 = n.w - 12
  const pts = hist.map((v, i) => [x0 + (i / Math.max(1, hist.length - 1)) * (x1 - x0), n.h - 10 - (v / hi) * 16] as [number, number])
  return (
    <>
      <title>{`${d.name}: ${fmtRate(rate)}/s now, ${d.count.toLocaleString('en-IN')} records seen`}</title>
      <rect width={n.w} height={n.h} rx={8} fill="#0c1013" stroke="#2a333c" />
      <circle cx={14} cy={18} r={3.5} fill={col} />
      <text x={24} y={22} fill="#e6e9e4" fontFamily={T.mono} fontSize={12}>{d.name}</text>
      <text x={12} y={44} fill={rate ? '#e6e9e4' : '#6b747c'} fontFamily={T.num} fontSize={13}>{fmtRate(rate)}<tspan fill="#6b747c" fontSize={9.5}> /s</tspan></text>
      <line x1={x0} x2={x1} y1={n.h - 9.5} y2={n.h - 9.5} stroke="#1e252c" />
      {pts.length > 1 && <path d={monotonePath(pts)} fill="none" stroke={col} strokeOpacity={0.8} strokeWidth={1.2} />}
    </>
  )
}

function TfNode({ n, d, r, rates }: { n: N; d: any; r: Record<string, number>; rates: Record<string, number> }) {
  const m = d.metrics ?? {}
  const c = m.counters ?? {}
  const live = d.state === 'live'
  const rt = live ? RUNTIME_LABEL[d.runtime] ?? d.runtime : 'SILENT'
  const rtW = rt.length * 6.4 + 14
  const name = d.label as string
  const figs: [string, string][] =
    name === 'fleetpulse-processor' ? [['in', `${fmtRate(m.in_per_s ?? 0)}/s`], ['out', `${fmtRate(m.out_per_s ?? 0)}/s`], ['p95', `${m.stages?.E?.p95_ms ?? '--'} ms`]]
    : name === 'pulse-city' ? [['in', `${fmtRate(r.in ?? 0)}/s`], ['rules fired', fmtN(Object.values(m.by_rule ?? {}).reduce((a: number, v: any) => a + v, 0))], ['p95', `${m.p95_ms ?? '--'} ms`]]
    : name === 'fleetpulse-quality' ? [['dead-letter in', `${fmtRate(rates['rejected.v1'] ?? 0)}/s`], ['metrics read', fmtN(c.metrics_seen ?? 0)], ['p95', `${m.p95_ms ?? '--'} ms`]]
    : name === 'fleetpulse-notary' ? [['sealed', fmtN(c.leaves ?? 0)], ['checkpoints', fmtN(c.checkpoints ?? 0)], ['head', m.chain_head ? `#${m.chain_head.slice(0, 6)}` : '--']]
    : [['in', fmtN(c.in ?? 0)], ['out', fmtN(c.out ?? 0)], ['p95', `${m.p95_ms ?? '--'} ms`]]
  const stages = m.stages ? Object.entries(m.stages as Record<string, any>) : null
  const maxOut = stages ? Math.max(1, ...stages.map(([, s]) => s.out ?? 0)) : 1
  return (
    <>
      <rect width={n.w} height={n.h} rx={8} fill="#141a20" stroke={d.runtime === 'condense' && live ? '#9fb0bf' : '#33404b'} strokeWidth={1.2} />
      <rect x={8} y={0} width={n.w - 16} height={2.5} rx={1.25} fill={live ? '#4fd18b' : '#5f6870'} />
      <Cpu x={12} y={13} width={15} height={15} color="#9fb0bf" strokeWidth={1.6} />
      <text x={33} y={25} fill="#e6e9e4" fontFamily={T.ui} fontWeight={600} fontSize={14.5}>{name}</text>
      <rect x={n.w - rtW - 10} y={34} width={rtW} height={17} rx={2} fill="none" stroke={!live ? '#5f6870' : d.runtime === 'condense' ? '#4fd18b' : '#7c8a96'} strokeDasharray={d.runtime === 'in-process' ? '3 2' : undefined} />
      <text x={n.w - 10 - rtW / 2} y={46} textAnchor="middle" fill={!live ? '#7c858d' : d.runtime === 'condense' ? '#4fd18b' : '#c3ced8'} fontFamily={T.mono} fontWeight={700} fontSize={9} letterSpacing="0.9">{rt}</text>
      <text x={12} y={46} fill="#7c858d" fontFamily={T.num} fontSize={10}>{m.transform_version ?? 'not reporting'}</text>
      {figs.map(([k, v], i) => {
        const fx = 12 + i * ((n.w - 24) / 3)
        return (
          <g key={k}>
            <text x={fx} y={68} fill="#6b747c" fontFamily={T.ui} fontSize={10.5}>{k}</text>
            <text x={fx} y={85} fill="#e6e9e4" fontFamily={T.num} fontSize={13}>{v}</text>
          </g>
        )
      })}
      {stages && (
        <g transform="translate(12,100)">
          {stages.map(([k, s], i) => {
            const bw = (n.w - 24 - 5 * 4) / 6
            const h = 4 + (Math.log10(1 + (s.out ?? 0)) / Math.log10(1 + maxOut)) * 26
            return (
              <g key={k} transform={`translate(${i * (bw + 4)},0)`}>
                <title>{`${k} ${STAGE_NAMES[k] ?? s.name}: ${s.out} out${s.p95_ms != null ? `, p95 ${s.p95_ms} ms` : ''}`}</title>
                <rect width={bw} height={30} rx={2} fill="#0e1216" />
                <rect y={30 - h} width={bw} height={h} rx={2} fill={k === 'E' ? '#4cc9f0' : '#3a4855'} />
                <text x={bw / 2} y={44} textAnchor="middle" fill="#9aa2a9" fontFamily={T.mono} fontSize={9.5}>{k}</text>
              </g>
            )
          })}
        </g>
      )}
    </>
  )
}

function PartnersNode({ n, d, rates }: { n: N; d: any; rates: Record<string, number> }) {
  const ps: any[] = d.partners ?? []
  const max = Math.max(1, ...ps.map((p) => p.received ?? 0))
  return (
    <>
      <rect width={n.w} height={n.h} rx={6} fill="#12171c" stroke="#2a333c" />
      <rect x={0} y={10} width={2.5} height={n.h - 20} rx={1} fill="#e05ad6" />
      <text x={13} y={21} fill="#e6e9e4" fontFamily={T.ui} fontWeight={600} fontSize={13.5}>Partner consumer groups</text>
      <text x={n.w - 12} y={21} textAnchor="end" fill="#6b747c" fontFamily={T.num} fontSize={10}>received</text>
      {ps.map((p, i) => {
        const y = 31 + i * 16
        const id = p.id.replace('sink:', '')
        const r = rates[id] ?? 0
        return (
          <g key={p.id} transform={`translate(13,${y})`}>
            <title>{`${p.label} · ${p.sub} · ${p.received} received`}</title>
            <text y={9} fill={p.received ? '#c3ced8' : '#6b747c'} fontFamily={T.ui} fontSize={11.5}>{p.label}</text>
            <rect x={104} y={2} width={64} height={7} rx={1.5} fill="#0e1216" />
            <rect x={104} y={2} width={Math.max(p.received ? 2 : 0, (64 * (p.received ?? 0)) / max)} height={7} rx={1.5} fill={r > 0 ? '#e05ad6' : '#6d3c69'} />
            <text x={n.w - 25} y={9} textAnchor="end" fill={p.received ? '#e6e9e4' : '#6b747c'} fontFamily={T.num} fontSize={10.5}>{fmtN(p.received ?? 0)}</text>
          </g>
        )
      })}
    </>
  )
}

// --------------------------------------------------------------------------------------------- throughput chart
function Throughput({ history }: { history: any[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(700)
  const [hx, setHx] = useState<number | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H = 128, top = 6, plotH = 66, lane = 13, left = 64, right = 8
  const raw = history.map((h) => Object.entries(h.topics).filter(([k]) => k.startsWith('raw.')).reduce((a, [, v]) => a + (v as number), 0))
  const state = history.map((h) => h.topics['state.v1'] ?? 0)
  const lanes: [string, string, number[]][] = [
    ['workflow', '#e05ad6', history.map((h) => h.topics['workflow.v1'] ?? 0)],
    ['alerts', '#f0524f', history.map((h) => h.topics['alerts.v1'] ?? 0)],
    ['dead-letter', '#f2a93b', history.map((h) => h.topics['rejected.v1'] ?? 0)],
  ]
  const hi = Math.max(1, ...raw, ...state) * 1.1
  const n = history.length
  const X = (i: number) => left + (n <= 1 ? 0 : (i / (n - 1)) * (w - left - right))
  const Y = (v: number) => top + plotH - (v / hi) * plotH
  const rawPts = raw.map((v, i) => [X(i), Y(v)] as [number, number])
  const statePts = state.map((v, i) => [X(i), Y(v)] as [number, number])
  const line = monotonePath(rawPts)
  const area = line && `${line}L${X(n - 1)},${top + plotH}L${X(0)},${top + plotH}Z`
  const idx = hx == null || n < 2 ? null : Math.max(0, Math.min(n - 1, Math.round(((hx - left) / (w - left - right)) * (n - 1))))
  const ticks = [0, hi / 2, hi]
  const span = n > 1 ? Math.round(history[n - 1].t - history[0].t) : 0
  return (
    <div className="fl-thru-in">
      <div className="fl-thru-h">
        <h3>Throughput</h3>
        <span className="muted">last {span ? `${Math.round(span / 60 * 10) / 10} min` : '--'} · sampled every 2 s by the API</span>
        <span className="fl-thru-key"><i style={{ background: '#7aa7d6' }} />ingest <i style={{ background: '#c9d0d5' }} />state out</span>
      </div>
      <div ref={ref} className="fl-thru-plot" onMouseMove={(e) => setHx(e.clientX - e.currentTarget.getBoundingClientRect().left)} onMouseLeave={() => setHx(null)}>
        {n < 2 ? <p className="empty">Collecting samples…</p> : (
          <svg width={w} height={H} role="img" aria-label="Records per second over time">
            <defs><linearGradient id="fl-ing" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7aa7d6" stopOpacity="0.32" /><stop offset="1" stopColor="#7aa7d6" stopOpacity="0.02" /></linearGradient></defs>
            {ticks.map((v, i) => <g key={i}><line x1={left} x2={w - right} y1={Y(v)} y2={Y(v)} stroke="#1c232a" /><text x={left - 6} y={Y(v) + 3.5} textAnchor="end" fill="#6b747c" fontFamily={T.num} fontSize={9.5}>{hi < 6 ? v.toFixed(1) : Math.round(v)}</text></g>)}
            <path d={area} fill="url(#fl-ing)" />
            <path d={line} fill="none" stroke="#7aa7d6" strokeWidth={1.6} />
            <path d={monotonePath(statePts)} fill="none" stroke="#c9d0d5" strokeWidth={1.4} strokeDasharray="4 3" />
            {lanes.map(([l, c, vs], li) => {
              const y = top + plotH + 12 + li * lane
              const m = Math.max(1, ...vs)
              return (
                <g key={l}>
                  <text x={left - 6} y={y + 4} textAnchor="end" fill="#6b747c" fontFamily={T.ui} fontSize={9.5}>{l}</text>
                  <line x1={left} x2={w - right} y1={y} y2={y} stroke="#161c22" />
                  {vs.map((v, i) => v > 0 && <rect key={i} x={X(i) - 1.5} y={y - 1.5 - (v / m) * 4} width={3} height={3 + (v / m) * 8} rx={1} fill={c} />)}
                </g>
              )
            })}
            {idx != null && (
              <g>
                <line x1={X(idx)} x2={X(idx)} y1={top} y2={H - 4} stroke="#4cc9f0" strokeOpacity={0.6} />
                <circle cx={X(idx)} cy={Y(raw[idx])} r={3} fill="#7aa7d6" />
                <circle cx={X(idx)} cy={Y(state[idx])} r={3} fill="#c9d0d5" />
              </g>
            )}
          </svg>
        )}
        {idx != null && n > 1 && (
          <div className="fl-tip" style={{ left: Math.min(w - 170, X(idx) + 10) }}>
            <b>{new Date(history[idx].t * 1000).toLocaleTimeString('en-IN', { hour12: false })}</b>
            <span><i style={{ background: '#7aa7d6' }} />ingest<em>{fmtRate(raw[idx])}/s</em></span>
            <span><i style={{ background: '#c9d0d5' }} />state<em>{fmtRate(state[idx])}/s</em></span>
            {lanes.map(([l, c, vs]) => <span key={l}><i style={{ background: c }} />{l}<em>{fmtRate(vs[idx])}/s</em></span>)}
          </div>
        )}
      </div>
    </div>
  )
}

// --------------------------------------------------------------------------------------------- side panels
function TracePanel({ trace, hop, playing, label, onHop, onPlay, onClose }: { trace: Trace; hop: number; playing: boolean; label: (id: string) => string; onHop: (i: number) => void; onPlay: () => void; onClose: () => void }) {
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => { list.current?.children[hop]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [hop])
  return (
    <div className="ins fl-trace">
      <div className="fl-insp-h">
        <h3><Route size={15} />{trace.title}</h3>
        <span className="mono muted fl-hop">{hop + 1}/{trace.hops.length}</span>
        <button onClick={onPlay} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>
        <button onClick={onClose} aria-label="Close trace" title="Close (Esc)"><X size={14} /></button>
      </div>
      <ol ref={list}>
        {trace.hops.map((h, i) => (
          <li key={i} className={i === hop ? 'on' : i < hop ? 'done' : ''} onClick={() => onHop(i)}>
            <span className={h.node.startsWith('topic:') ? 'mono' : ''}>{label(h.node)}</span>
            {i === hop && <p>{h.text}</p>}
          </li>
        ))}
      </ol>
    </div>
  )
}

function Inspector({ d, rates, topo, tfRate, hist, onClose }: { d: any; rates: Record<string, number>; topo: any; tfRate: Record<string, number>; hist: number[]; onClose: () => void }) {
  const head = (icon: ReactNode, title: ReactNode, extra?: ReactNode) => (
    <div className="fl-insp-h"><h3>{icon}{title}</h3>{extra}<button onClick={onClose} aria-label="Close" title="Close"><X size={14} /></button></div>
  )
  if (d.id?.startsWith('tf:')) {
    const m = d.metrics ?? {}
    const counters = Object.entries(m.counters ?? {}).filter(([, v]) => typeof v === 'number')
    const page = ({ 'tf:fleetpulse-processor': '/xray', 'tf:fleetpulse-quality': '/quality', 'tf:fleetpulse-notary': '/notary', 'tf:pulse-city': '/city' } as Record<string, string>)[d.id]
    return (
      <div className="ins">
        {head(<Cpu size={15} />, d.label, page && <Link className="fl-open" to={page}>Open</Link>)}
        <div className="ins-row"><StateRibbon state={d.state === 'live' ? 'live' : 'unknown'}>{d.runtime ?? 'not reporting'}</StateRibbon>{d.age_s != null && <span className="mono muted">metrics {d.age_s}s ago</span>}</div>
        <div className="fl-insp-grid">
          <dl className="ins-kv">
            <div><dt>Version</dt><dd>{m.transform_version ?? '--'}</dd></div>
            <div><dt>Config</dt><dd>{m.config_version ?? '--'}</dd></div>
            <div><dt>Consumer group</dt><dd>{d.consumer_group ?? '--'}</dd></div>
            <div><dt>p95 per record</dt><dd>{m.p95_ms ?? m.stages?.E?.p95_ms ?? '--'} ms</dd></div>
          </dl>
          <div>
            <h4>Reads</h4>
            <ul className="ins-topics">{d.inputs.map((t: string) => <li key={t}><span className="mono"><i style={{ background: topicTone(t) }} />{t}</span><em>{fmtRate(rates[t] ?? 0)}/s</em></li>)}</ul>
            <h4>Writes</h4>
            <ul className="ins-topics">{d.outputs.map((t: string) => <li key={t}><span className="mono"><i style={{ background: topicTone(t) }} />{t}</span><em>{fmtRate(rates[t] ?? 0)}/s</em></li>)}</ul>
          </div>
        </div>
        {counters.length > 0 && <div className="fl-counters">{counters.slice(0, 6).map(([k, v]) => <span key={k}><small>{k.replaceAll('_', ' ')}</small><b>{fmtN(v as number)}</b>{tfRate[k] ? <em>+{fmtRate(tfRate[k])}/s</em> : null}</span>)}</div>}
      </div>
    )
  }
  if (d.id?.startsWith('topic:')) {
    const producers = [...topo.sources.filter((s: any) => s.out.includes(d.name)).map((s: any) => s.label), ...topo.transforms.filter((t: any) => t.outputs.includes(d.name)).map((t: any) => t.label)]
    const consumers = [...topo.transforms.filter((t: any) => t.inputs.includes(d.name)).map((t: any) => t.label), ...topo.sinks.filter((s: any) => s.in.includes(d.name)).map((s: any) => s.label)]
    return (
      <div className="ins">
        {head(<Radio size={15} />, <span className="mono">{topo.prefix}{d.name}</span>)}
        <div className="fl-insp-grid">
          <div>
            <dl className="ins-kv">
              <div><dt>Records seen</dt><dd>{d.count.toLocaleString('en-IN')}</dd></div>
              <div><dt>Rate now</dt><dd>{fmtRate(rates[d.name] ?? 0)}/s</dd></div>
            </dl>
            <Spark data={hist} w={250} h={34} color={topicTone(d.name)} />
          </div>
          <div>
            <h4>Produced by</h4><ul className="ins-list">{producers.map((p) => <li key={p}>{p}</li>)}{!producers.length && <li className="muted">app backend</li>}</ul>
            <h4>Consumed by</h4><ul className="ins-list">{consumers.slice(0, 4).map((p) => <li key={p}>{p}</li>)}{consumers.length > 4 && <li className="muted">+{consumers.length - 4} partner groups</li>}</ul>
          </div>
        </div>
      </div>
    )
  }
  if (d.partners) {
    return (
      <div className="ins">
        {head(<Radio size={15} />, 'Partner consumer groups', <Link className="fl-open" to="/hub">Open</Link>)}
        <p className="muted small">Each sandbox company reads workflow.v1 in its own consumer group, so a slow partner never holds up the others.</p>
        <table className="fl-ptable"><tbody>{d.partners.map((p: any) => <tr key={p.id}><td>{p.label}</td><td className="mono muted">{p.party}</td><td className="mono muted">{p.sub.replace('group ', '')}</td><td className="mono">{fmtN(p.received ?? 0)}</td></tr>)}</tbody></table>
      </div>
    )
  }
  return (
    <div className="ins">
      {head(<Radio size={15} />, d.label)}
      <p className="muted small">{d.sub}</p>
      {d.out && <><h4>Writes to</h4><ul className="ins-topics">{d.out.map((t: string) => <li key={t}><span className="mono"><i style={{ background: topicTone(t) }} />{t}</span><em>{fmtRate(rates[t] ?? 0)}/s</em></li>)}</ul></>}
      {d.in && <><h4>Reads</h4><ul className="ins-topics">{d.in.map((t: string) => <li key={t}><span className="mono"><i style={{ background: topicTone(t) }} />{t}</span><em>{fmtRate(rates[t] ?? 0)}/s</em></li>)}</ul></>}
    </div>
  )
}
