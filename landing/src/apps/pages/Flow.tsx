// /flow: the whole stream system as a live, explorable instrument. Sources → input topics → Condense transforms →
// output topics → downstream transforms and consumer groups. Edge weight and dash speed follow the measured rate;
// every transform states where it runs. Pan (drag), zoom (wheel), click for the inspector, export a PNG.
import { Cpu, Download, Maximize2, Minus, Plus, Radio } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react'
import { Shell } from '../Shell'
import { usePoll } from '../api'
import { StateRibbon } from '../kit'
import './streamops.css'

type N = { id: string; kind: 'src' | 'topic' | 'tf' | 'sink'; label: string; sub?: string; x: number; y: number; w: number; h: number; data: any }
type E = { id: string; from: string; to: string; topic: string; back?: boolean }

const COL = { src: 40, raw: 330, tf1: 620, out: 910, tf2: 1200, sink: 1490 }
const W = { src: 210, topic: 190, tf: 230, sink: 200 }
const RUNTIME_LABEL: Record<string, string> = { condense: 'CONDENSE', 'kafka-runner': 'KAFKA RUNNER', 'in-process': 'IN-PROCESS' }

function layout(t: any): { nodes: N[]; edges: E[]; width: number; height: number } {
  const nodes: N[] = []
  const edges: E[] = []
  const col = (items: any[], x: number, w: number, h: number, kind: N['kind'], gap: number, top = 60) => {
    const span = (items.length - 1) * gap
    items.forEach((d, i) => nodes.push({ id: d.id, kind, label: d.label ?? d.name, sub: d.sub, x, y: top + 330 - span / 2 + i * gap, w, h, data: d }))
  }
  const topics: any[] = t.topics ?? []
  const raw = topics.filter((x) => x.name.startsWith('raw.'))
  const out = topics.filter((x) => !x.name.startsWith('raw.'))
  const tfs: any[] = t.transforms ?? []
  const primary = tfs.filter((x) => x.inputs.some((i: string) => i.startsWith('raw.')))
  const downstream = tfs.filter((x) => !x.inputs.some((i: string) => i.startsWith('raw.')))
  col(t.sources ?? [], COL.src, W.src, 52, 'src', 92)
  col(raw.map((x) => ({ ...x, label: x.name })), COL.raw, W.topic, 40, 'topic', 104)
  col(primary, COL.tf1, W.tf, 92, 'tf', 170)
  col(out.map((x) => ({ ...x, label: x.name })), COL.out, W.topic, 40, 'topic', 96)
  col(downstream, COL.tf2, W.tf, 92, 'tf', 190, -10)
  col(t.sinks ?? [], COL.sink, W.sink, 46, 'sink', 70)
  const topicId = (name: string) => `topic:${name}`
  for (const s of t.sources ?? []) for (const o of s.out) edges.push({ id: `${s.id}>${o}`, from: s.id, to: topicId(o), topic: o })
  for (const tf of tfs) {
    for (const i of tf.inputs) edges.push({ id: `${i}>${tf.id}`, from: topicId(i), to: tf.id, topic: i })
    for (const o of tf.outputs) edges.push({ id: `${tf.id}>${o}`, from: tf.id, to: topicId(o), topic: o, back: downstream.includes(tf) })
  }
  for (const s of t.sinks ?? []) for (const i of s.in) edges.push({ id: `${i}>${s.id}`, from: topicId(i), to: s.id, topic: i })
  edges.push({ id: 'app>ml', from: 'sink:app', to: topicId('ml.v1'), topic: 'ml.v1', back: true })
  const ys = nodes.map((n) => n.y + n.h)
  return { nodes, edges, width: COL.sink + W.sink + 40, height: Math.max(...ys, 700) + 120 }
}

function path(a: N, b: N, back?: boolean) {
  if (back) { // return path: leave the bottom of the producer, loop under the graph, enter the consumer from below
    const sx = a.x + a.w / 2, sy = a.y + a.h, tx = b.x + b.w / 2, ty = b.y + b.h
    const dip = Math.max(sy, ty) + 70 + Math.abs(sx - tx) * 0.06
    return `M${sx},${sy} C${sx},${dip} ${tx},${dip} ${tx},${ty}`
  }
  const sx = a.x + a.w, sy = a.y + a.h / 2, tx = b.x, ty = b.y + b.h / 2
  const dx = Math.max(40, (tx - sx) * 0.5)
  return `M${sx},${sy} C${sx + dx},${sy} ${tx - dx},${ty} ${tx},${ty}`
}

export default function Flow() {
  const { data: topo } = usePoll<any>('/api/pipeline/topology', 2000)
  const [rates, setRates] = useState<Record<string, number>>({})
  const prev = useRef<{ at: number; counts: Record<string, number> } | null>(null)
  const [sel, setSel] = useState<string | null>('tf:fleetpulse-processor')
  const [hover, setHover] = useState<string | null>(null)
  const [view, setView] = useState({ x: 0, y: 0, k: 0.62 })
  const box = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null)

  // rates: diff cumulative topic counts between polls
  useEffect(() => {
    if (!topo) return
    const counts = Object.fromEntries(topo.topics.map((t: any) => [t.name, t.count]))
    const p = prev.current
    if (p) {
      const dt = Math.max(0.5, topo.at - p.at)
      setRates(Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Math.max(0, ((v as number) - (p.counts[k] ?? 0)) / dt)])))
    }
    prev.current = { at: topo.at, counts }
  }, [topo?.at])

  const g = useMemo(() => (topo ? layout(topo) : null), [topo ? JSON.stringify([topo.sources, topo.transforms.map((t: any) => t.id), topo.topics.map((t: any) => t.name), topo.sinks.map((s: any) => s.id)]) : null])
  const byId = useMemo(() => new Map((g?.nodes ?? []).map((n) => [n.id, n])), [g])
  const live = useMemo(() => new Map<string, N>([...(g?.nodes ?? []).map((n) => [n.id, n] as [string, N])]), [g])
  const nodeData = (id: string) => {
    if (!topo) return null
    return topo.transforms.find((x: any) => x.id === id) ?? topo.topics.find((x: any) => x.id === id) ?? topo.sources.find((x: any) => x.id === id) ?? topo.sinks.find((x: any) => x.id === id)
  }
  const focus = hover
  const lit = useMemo(() => {
    if (!focus || !g) return null
    const s = new Set<string>([focus])
    for (const e of g.edges) if (e.from === focus || e.to === focus) { s.add(e.id); s.add(e.from); s.add(e.to) }
    return s
  }, [focus, g])

  const fit = () => {
    if (!g || !box.current) return
    const r = box.current.getBoundingClientRect()
    const k = Math.min(r.width / g.width, r.height / g.height) * 0.96
    setView({ k, x: (r.width - g.width * k) / 2, y: (r.height - g.height * k) / 2 })
  }
  useEffect(() => { fit() }, [!!g])
  useEffect(() => {
    const el = box.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top
      setView((v) => {
        const k = Math.min(2.2, Math.max(0.25, v.k * Math.exp(-e.deltaY * 0.0015)))
        return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k }
      })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  const down = (e: RPE) => { if ((e.target as Element).closest('[data-node]')) return; drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; (e.currentTarget as Element).setPointerCapture(e.pointerId) }
  const move = (e: RPE) => { const d = drag.current; if (d) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y })) }
  const up = () => { drag.current = null }
  const zoom = (f: number) => setView((v) => { const r = box.current!.getBoundingClientRect(); const cx = r.width / 2, cy = r.height / 2; const k = Math.min(2.2, Math.max(0.25, v.k * f)); return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k } })

  const exportPng = () => {
    if (!svg.current || !g) return
    const clone = svg.current.cloneNode(true) as SVGSVGElement
    clone.querySelector('g[data-viewport]')?.setAttribute('transform', '')
    clone.setAttribute('viewBox', `0 0 ${g.width} ${g.height}`)
    clone.setAttribute('width', String(g.width * 2)); clone.setAttribute('height', String(g.height * 2))
    const src = new XMLSerializer().serializeToString(clone)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = g.width * 2; c.height = g.height * 2
      const x = c.getContext('2d')!; x.fillStyle = '#0a0d10'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0)
      const a = document.createElement('a'); a.download = 'fleetpulse-pipeline.png'; a.href = c.toDataURL('image/png'); a.click()
    }
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src)
  }

  const selData = sel ? nodeData(sel) : null
  const inCondense = topo?.transforms.filter((t: any) => t.runtime === 'condense').length ?? 0
  return (
    <Shell theme="ops" title="Pipeline canvas">
      <div className="fl">
        <header className="so-head">
          <div>
            <h1>Pipeline canvas</h1>
            <p className="muted">Every source, Kafka topic, Condense transform and consumer group in one live graph. Line weight and speed follow the measured message rate.</p>
          </div>
          <div className="so-stats">
            <div><small>Transforms</small><b>{topo?.transforms.length ?? '--'}</b></div>
            <div><small>In Condense now</small><b className={inCondense ? 'ok' : ''}>{topo ? inCondense : '--'}</b></div>
            <div><small>Topics</small><b>{topo ? `${topo.budget.topics_used}/${topo.budget.topics_cap}` : '--'}</b></div>
            <div><small>Mode</small><b>{topo?.mode ?? '--'}</b></div>
          </div>
        </header>
        <div className="fl-body">
          <div className="fl-canvas" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}>
            <div className="fl-tools">
              <button onClick={() => zoom(1.2)} aria-label="Zoom in"><Plus size={15} /></button>
              <button onClick={() => zoom(1 / 1.2)} aria-label="Zoom out"><Minus size={15} /></button>
              <button onClick={fit} aria-label="Fit to view"><Maximize2 size={14} /></button>
              <span />
              <button onClick={exportPng} className="wide"><Download size={14} />Export PNG</button>
            </div>
            {!g && <div className="map-loading"><span className="skel" />Reading the topology…</div>}
            {g && (
              <svg ref={svg} xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" role="img" aria-label="FleetPulse stream topology">
                <defs>
                  <pattern id="fl-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#1a2026" strokeWidth="1" /></pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#fl-grid)" />
                <g data-viewport transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
                  {[['Sources', COL.src], ['Input topics', COL.raw], ['Condense transforms', COL.tf1], ['Output topics', COL.out], ['Downstream transforms', COL.tf2], ['Consumer groups', COL.sink]].map(([l, x]) => (
                    <text key={l as string} x={x as number} y={18} fill="#6b747c" fontFamily="B612 Mono, monospace" fontSize={12} letterSpacing="1.5">{String(l).toUpperCase()}</text>
                  ))}
                  {g.edges.map((e) => {
                    const a = live.get(e.from), b = live.get(e.to)
                    if (!a || !b) return null
                    const r = rates[e.topic] ?? 0
                    const dim = lit && !lit.has(e.id)
                    const col = e.topic.startsWith('raw.') ? '#7aa7d6' : e.topic === 'alerts.v1' ? '#f0524f' : e.topic === 'rejected.v1' ? '#f2a93b' : e.topic === 'workflow.v1' ? '#e05ad6' : e.topic === 'ml.v1' ? '#d68fb4' : '#c9d0d5'
                    const d = path(a, b, e.back)
                    return (
                      <g key={e.id} opacity={dim ? 0.12 : 1}>
                        <path d={d} fill="none" stroke={col} strokeOpacity={0.28} strokeWidth={1.2 + Math.min(3.5, Math.log2(1 + r))} />
                        {r > 0 && <path d={d} fill="none" stroke={col} strokeWidth={1.6} strokeDasharray="3 11" strokeLinecap="round" className="fl-flow"
                          style={{ animationDuration: `${Math.max(0.6, 5 / Math.sqrt(1 + r))}s` }} />}
                      </g>
                    )
                  })}
                  {g.nodes.map((n) => {
                    const d = nodeData(n.id) ?? n.data
                    const dim = lit && !lit.has(n.id)
                    const on = sel === n.id
                    const r = n.kind === 'topic' ? rates[d.name] ?? 0 : null
                    return (
                      <g key={n.id} data-node transform={`translate(${n.x},${n.y})`} opacity={dim ? 0.3 : 1} style={{ cursor: 'pointer' }}
                        onClick={() => setSel(n.id)} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)}>
                        {n.kind === 'tf' ? (
                          <>
                            <rect width={n.w} height={n.h} rx={8} fill="#12171c" stroke={on ? '#4cc9f0' : d.runtime === 'condense' ? '#9fb0bf' : '#2e3740'} strokeWidth={on ? 2 : 1.2} />
                            <rect x={0.5} y={0.5} width={n.w - 1} height={3} rx={1.5} fill={d.state === 'live' ? '#4fd18b' : '#5f6870'} />
                            <text x={14} y={30} fill="#e6e9e4" fontFamily="Barlow, sans-serif" fontWeight={600} fontSize={15}>{n.label}</text>
                            <text x={14} y={50} fill="#9aa2a9" fontFamily="B612, monospace" fontSize={11}>{d.inputs?.length ?? 0} in · {d.outputs?.length ?? 0} out{d.metrics?.p95_ms != null ? ` · p95 ${d.metrics.p95_ms} ms` : ''}</text>
                            <rect x={14} y={62} width={d.runtime === 'condense' ? 86 : 100} height={18} rx={2} fill="none" stroke={d.state !== 'live' ? '#5f6870' : d.runtime === 'condense' ? '#4fd18b' : '#9fb0bf'} strokeDasharray={d.runtime === 'in-process' ? '3 2' : undefined} />
                            <text x={22} y={75} fill={d.state !== 'live' ? '#7c858d' : d.runtime === 'condense' ? '#4fd18b' : '#c3ced8'} fontFamily="B612 Mono, monospace" fontWeight={700} fontSize={10} letterSpacing="1">{d.state !== 'live' ? 'SILENT' : RUNTIME_LABEL[d.runtime] ?? d.runtime}</text>
                          </>
                        ) : n.kind === 'topic' ? (
                          <>
                            <rect width={n.w} height={n.h} rx={20} fill="#0d1114" stroke={on ? '#4cc9f0' : '#2e3740'} strokeWidth={on ? 2 : 1} />
                            <text x={16} y={25} fill="#e6e9e4" fontFamily="B612 Mono, monospace" fontSize={12.5}>{n.label}</text>
                            <text x={n.w - 14} y={25} textAnchor="end" fill={r ? '#4fd18b' : '#6b747c'} fontFamily="B612, monospace" fontSize={11}>{r ? `${r.toFixed(1)}/s` : d.count ? d.count.toLocaleString('en-IN') : '0'}</text>
                          </>
                        ) : (
                          <>
                            <rect width={n.w} height={n.h} rx={6} fill="#101418" stroke={on ? '#4cc9f0' : '#222a32'} strokeWidth={on ? 2 : 1} />
                            {d.condense && <rect x={n.w - 70} y={8} width={60} height={15} rx={2} fill="none" stroke="#9fb0bf" />}
                            {d.condense && <text x={n.w - 64} y={19} fill="#c3ced8" fontFamily="B612 Mono, monospace" fontWeight={700} fontSize={8.5}>CONDENSE</text>}
                            <text x={12} y={21} fill="#e6e9e4" fontFamily="Barlow, sans-serif" fontWeight={600} fontSize={13}>{n.label}</text>
                            <text x={12} y={38} fill="#7c858d" fontFamily="Barlow, sans-serif" fontSize={11}>{n.sub}</text>
                          </>
                        )}
                      </g>
                    )
                  })}
                </g>
              </svg>
            )}
            <div className="fl-legend">
              <span><i style={{ background: '#7aa7d6' }} />raw input</span><span><i style={{ background: '#c9d0d5' }} />state</span>
              <span><i style={{ background: '#f0524f' }} />alerts</span><span><i style={{ background: '#f2a93b' }} />dead-letter</span>
              <span><i style={{ background: '#e05ad6' }} />workflow</span><span className="muted">drag to pan · wheel to zoom</span>
            </div>
          </div>
          <aside className="fl-insp card">
            {!selData && <p className="empty">Select a node.</p>}
            {selData && <Inspector d={selData} rates={rates} topo={topo} byId={byId} />}
          </aside>
        </div>
      </div>
    </Shell>
  )
}

function Inspector({ d, rates, topo }: { d: any; rates: Record<string, number>; topo: any; byId: Map<string, N> }) {
  if (d.id?.startsWith('tf:')) {
    const m = d.metrics ?? {}
    const counters = m.counters ?? (m.stages ? Object.fromEntries(Object.entries(m.stages).map(([k, v]: any) => [`stage ${k} out`, v.out])) : {})
    return (
      <div className="ins">
        <h3><Cpu size={15} />{d.label}</h3>
        <div className="ins-row"><StateRibbon state={d.state === 'live' ? 'live' : 'unknown'}>{d.runtime ?? 'not reporting'}</StateRibbon>{d.age_s != null && <span className="mono muted">{d.age_s}s ago</span>}</div>
        <dl className="ins-kv">
          <div><dt>Version</dt><dd>{m.transform_version ?? '--'}</dd></div>
          <div><dt>p95 per record</dt><dd>{m.p95_ms ?? m.stages?.E?.p95_ms ?? '--'} ms</dd></div>
          <div><dt>Consumer group</dt><dd>{d.consumer_group ?? '--'}</dd></div>
          <div><dt>Uptime</dt><dd>{m.uptime_s != null ? `${Math.round(m.uptime_s)} s` : '--'}</dd></div>
        </dl>
        <h4>Reads</h4>
        <ul className="ins-topics">{d.inputs.map((t: string) => <li key={t}><span className="mono">{topo.prefix}{t}</span><em>{(rates[t] ?? 0).toFixed(1)}/s</em></li>)}</ul>
        <h4>Writes</h4>
        <ul className="ins-topics">{d.outputs.map((t: string) => <li key={t}><span className="mono">{topo.prefix}{t}</span><em>{(rates[t] ?? 0).toFixed(1)}/s</em></li>)}</ul>
        {Object.keys(counters).length > 0 && <><h4>Counters</h4><dl className="ins-kv">{Object.entries(counters).slice(0, 8).map(([k, v]) => <div key={k}><dt>{k.replaceAll('_', ' ')}</dt><dd>{Number(v).toLocaleString('en-IN')}</dd></div>)}</dl></>}
      </div>
    )
  }
  if (d.id?.startsWith('topic:')) {
    const producers = [...topo.sources.filter((s: any) => s.out.includes(d.name)).map((s: any) => s.label), ...topo.transforms.filter((t: any) => t.outputs.includes(d.name)).map((t: any) => t.label)]
    const consumers = [...topo.transforms.filter((t: any) => t.inputs.includes(d.name)).map((t: any) => t.label), ...topo.sinks.filter((s: any) => s.in.includes(d.name)).map((s: any) => s.label)]
    return (
      <div className="ins">
        <h3><Radio size={15} /><span className="mono">{topo.prefix}{d.name}</span></h3>
        <dl className="ins-kv">
          <div><dt>Records seen</dt><dd>{d.count.toLocaleString('en-IN')}</dd></div>
          <div><dt>Rate now</dt><dd>{(rates[d.name] ?? 0).toFixed(2)}/s</dd></div>
        </dl>
        <h4>Produced by</h4><ul className="ins-list">{producers.map((p) => <li key={p}>{p}</li>)}{!producers.length && <li className="muted">app backend</li>}</ul>
        <h4>Consumed by</h4><ul className="ins-list">{consumers.map((p) => <li key={p}>{p}</li>)}</ul>
      </div>
    )
  }
  return (
    <div className="ins">
      <h3>{d.label}</h3>
      <p className="muted">{d.sub}</p>
      {d.out && <><h4>Writes to</h4><ul className="ins-list">{d.out.map((t: string) => <li key={t} className="mono">{t}</li>)}</ul></>}
      {d.in && <><h4>Reads</h4><ul className="ins-list">{d.in.map((t: string) => <li key={t} className="mono">{t}</li>)}</ul></>}
      {d.received != null && <dl className="ins-kv"><div><dt>Requests received</dt><dd>{d.received}</dd></div></dl>}
    </div>
  )
}
