// Pipeline X-Ray: the inside of fleetpulse-processor, live. /flow shows the whole system; this page opens the
// transform. A funnel band whose thickness is the record count at each stage (A ingest → F route), live particles
// for real records, per-stage rates and latency from the transform's own pipeline.metrics, a dead-letter chute, the
// suppression the risk stage performs, and a tape of individual records with what happened to each. Click a record
// (or open /xray?event=ID) to compare what was received with what the transform derived from it.
import { ExternalLink, Pause, Play, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Shell } from '../Shell'
import { get, onLive, usePoll, type LiveMsg } from '../api'
import { CondenseTag, EvidenceChip, StateRibbon, topicColor } from '../kit'
import { Spark } from '../ui'
import './xray.css'

const W = 1520, H = 480
const INPUTS = ['raw.vehicle.v1', 'raw.ops.v1', 'raw.infra.v1', 'raw.context.v1']
const OUTPUTS = ['state.v1', 'alerts.v1', 'workflow.v1', 'ml.v1', 'rejected.v1']
const STAGES = ['A', 'B', 'C', 'D', 'E', 'F']
const ABOUT: Record<string, string> = {
  A: 'Reads every raw topic in one consumer group; de-duplicates by event id.',
  B: 'Checks schema, ranges and timestamps; failures go to the dead-letter topic with a code.',
  C: 'Joins the record to its trip, vehicle, route and SLA.',
  D: 'Windows recent readings per vehicle; one input can update several trips, so counts grow here.',
  E: 'Scores risk R and checks constraints; unchanged results are suppressed instead of re-published.',
  F: 'Picks the output topic for each result and keys it by trip.',
}
const IN_X = 24, IN_W = 196, OUT_X = 1300, OUT_W = 196
const ST_X0 = 318, ST_W = 118, ST_GAP = 30
const CY = 236, BAND = 86, MOD_T = 64, MOD_B = 400
const xs = (i: number) => ST_X0 + i * (ST_W + ST_GAP)
const yIn = (i: number) => 104 + i * 88
const yOut = (i: number) => 84 + i * 76
const F_RIGHT = xs(5) + ST_W

type P = { el: SVGCircleElement; pts: [number, number][]; t0: number; dur: number; fall?: boolean }
type Tape = { id: string; at: string; topic: string; kind: string; title: string; who?: string; tag: string; tone: string; msg: LiveMsg }

function lerpPath(pts: [number, number][], f: number): [number, number] {
  const seg: number[] = []
  let tot = 0
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); tot += d }
  let want = f * tot
  for (let i = 0; i < seg.length; i++) {
    if (want <= seg[i]) { const k = seg[i] ? want / seg[i] : 0; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k] }
    want -= seg[i]
  }
  return pts[pts.length - 1]
}
const fmt = (n: number | null | undefined) => (n == null ? '--' : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : Math.round(n).toLocaleString('en-IN'))
const fr = (r: number) => (r >= 100 ? r.toFixed(0) : r >= 10 ? r.toFixed(1) : r.toFixed(2))
const ms = (v: number | null | undefined) => (v == null ? '--' : v < 0.01 ? `${(v * 1000).toFixed(0)} µs` : v < 1 ? `${v.toFixed(2)} ms` : `${v.toFixed(1)} ms`)

function toTape(msg: LiveMsg): Tape | null {
  const d = msg.data ?? {}
  const topic: string = d.topic ?? (msg.type === 'trip' ? 'state.v1' : msg.type === 'alert' ? 'alerts.v1' : msg.type === 'rejected' ? 'rejected.v1' : msg.type)
  const at = new Date().toLocaleTimeString('en-GB', { hour12: false }) // arrival time here; event times mix scenario and wall clocks
  const id = d.event_id ?? `${msg.type}-${msg.cursor}`
  if (msg.type === 'input') return { id, at, topic, kind: 'in', title: d.event_type, who: d.entity_id, tag: 'IN', tone: 'in', msg }
  if (msg.type === 'trip') {
    const R = d.risk?.R
    const band = d.risk?.band ?? 'state'
    return { id, at, topic, kind: 'out', title: `state v${d.state_version ?? '?'}${R != null ? ` · R ${Math.round(R)}` : ''}`, who: d.trip_id, tag: band.toUpperCase(), tone: band === 'urgent' || band === 'critical' ? 'crit' : band === 'high' ? 'warn' : band === 'watch' || band === 'monitor' ? 'sel' : 'ok', msg }
  }
  if (msg.type === 'alert') return { id, at, topic, kind: 'out', title: `${d.event_type ?? 'alert'}${d.reason_codes?.[0] ? ` · ${d.reason_codes[0]}` : ''}`, who: d.trip_id, tag: 'ALERT', tone: 'crit', msg }
  if (msg.type === 'rejected') return { id, at, topic, kind: 'rej', title: `${d.source_event_type ?? 'record'} · ${d.error_code ?? 'invalid'}`, who: d.source_event_id, tag: 'DEAD-LETTER', tone: 'warn', msg }
  if (topic === 'workflow.v1') return { id, at, topic, kind: 'out', title: d.event_type ?? 'workflow', who: d.trip_id ?? d.payload?.party, tag: 'WORKFLOW', tone: 'route', msg }
  if (msg.type === 'hazard') return { id, at, topic, kind: 'out', title: d.event_type ?? 'hazard', who: d.hotspot_id, tag: 'CITY', tone: 'warn', msg }
  return null
}

export default function Xray() {
  const { data } = usePoll<any>('/api/pipeline/live', 2000)
  const [params, setParams] = useSearchParams()
  const [inspect, setInspect] = useState<any | null>(null)
  const layer = useRef<SVGGElement>(null)
  const parts = useRef<P[]>([])
  const rate = useRef({ n: 0, t: performance.now() })
  const [eps, setEps] = useState(0)
  const [tape, setTape] = useState<Tape[]>([])
  const tapeBuf = useRef<Tape[]>([])
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(false)
  pausedRef.current = paused
  const [hoverStage, setHoverStage] = useState<string | null>(null)
  const prev = useRef<{ seq: number; at: number; stages: Record<string, number>; topics: Record<string, number>; supp: number } | null>(null)
  const [stageRate, setStageRate] = useState<Record<string, number>>({})
  const [topicRate, setTopicRate] = useState<Record<string, number>>({})
  const [hist, setHist] = useState<{ inp: number[]; out: number[] }>({ inp: [], out: [] })

  const m = data?.metrics?.payload
  const st = data?.status
  const kafka = data?.kafka
  const groups: any[] = kafka?.groups ?? []
  const stages: Record<string, any> = m?.stages ?? {}
  const counters = m?.counters ?? {}

  // per-stage and per-output rates: diff the transform's cumulative counters between metrics snapshots
  useEffect(() => {
    if (!m) return
    const now = performance.now()
    const cur = { seq: m.seq, at: now, stages: Object.fromEntries(STAGES.map((k) => [k, stages[k]?.out ?? 0])), topics: { ...(m.out_by_topic ?? {}) } as Record<string, number>, supp: counters.suppressed ?? 0 }
    const p = prev.current
    if (p && p.seq !== cur.seq) {
      const dt = Math.max(0.5, (now - p.at) / 1000)
      setStageRate(Object.fromEntries(STAGES.map((k) => [k, Math.max(0, (cur.stages[k] - (p.stages[k] ?? 0)) / dt)])))
      setTopicRate(Object.fromEntries(Object.keys(cur.topics).map((k) => [k, Math.max(0, (cur.topics[k] - (p.topics[k] ?? 0)) / dt)])))
    }
    if (!p || p.seq !== cur.seq) {
      prev.current = cur
      setHist((h) => ({ inp: [...h.inp, m.in_per_s ?? 0].slice(-40), out: [...h.out, m.out_per_s ?? 0].slice(-40) }))
    }
  }, [m?.seq])

  // live particles and the record tape
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const spawn = (msg: LiveMsg) => {
      const t = toTape(msg)
      if (t && !pausedRef.current) tapeBuf.current.push(t)
      const g = layer.current
      if (!g) return
      const now = performance.now()
      rate.current.n++
      if (parts.current.length > 80 || reduce || document.hidden) return // sample: never more than ~80 in flight; none while hidden
      const topic: string = msg.data?.topic ?? (msg.type === 'trip' ? 'state.v1' : msg.type === 'alert' ? 'alerts.v1' : msg.type === 'rejected' ? 'rejected.v1' : '')
      let pts: [number, number][]
      let fall = false
      const jitter = () => (Math.random() - 0.5) * 30
      if (msg.type === 'input') {
        const i = Math.max(0, INPUTS.indexOf(topic))
        const j = jitter()
        pts = [[IN_X + IN_W, yIn(i)], [xs(0) - 8, CY + j * 0.6], ...STAGES.map((_, k) => [xs(k) + ST_W / 2, CY + j * (k === 4 ? 0.4 : 0.8)] as [number, number]), [xs(4) + ST_W / 2 + 20, CY + j * 0.3]]
      } else if (msg.type === 'rejected') {
        pts = [[xs(1) + ST_W / 2, CY], [xs(1) + ST_W / 2, MOD_B + 8], [xs(1) + ST_W / 2 + 26, H - 28]]
        fall = true
      } else if (['trip', 'alert', 'hazard'].includes(msg.type) || topic === 'workflow.v1' || topic === 'ml.v1') {
        const o = Math.max(0, OUTPUTS.indexOf(topic || 'state.v1'))
        pts = [[xs(4) + ST_W / 2, CY], [xs(5) + ST_W / 2, CY], [F_RIGHT + 8, CY], [OUT_X, yOut(o)], [OUT_X + 18, yOut(o)]]
      } else return
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      el.setAttribute('r', msg.type === 'alert' ? '5.5' : '3.4')
      el.setAttribute('fill', topicColor(msg.type === 'input' ? topic : topic || 'state.v1'))
      el.setAttribute('class', `pt ${fall ? 'rej' : ''}`)
      el.addEventListener('click', () => open(msg))
      g.appendChild(el)
      parts.current.push({ el, pts, t0: now, dur: fall ? 1400 : msg.type === 'input' ? 2600 + Math.random() * 600 : 1500 + Math.random() * 400, fall })
    }
    const off = onLive(spawn)
    let raf = 0
    const tick = () => {
      const now = performance.now()
      parts.current = parts.current.filter((p) => {
        const f = (now - p.t0) / p.dur
        if (f >= 1) { p.el.remove(); return false }
        const [x, y] = lerpPath(p.pts, f)
        p.el.setAttribute('cx', x.toFixed(1))
        p.el.setAttribute('cy', y.toFixed(1))
        p.el.setAttribute('opacity', String(f > 0.86 ? (1 - f) / 0.14 : f < 0.06 ? f / 0.06 : 1))
        return true
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    // tape and rate on a timer, not on animation frames: hidden tabs pause rAF but the tape should still fill
    const mounted = performance.now()
    const flush = setInterval(() => {
      const now = performance.now()
      if (now - mounted > 2500) setEps(rate.current.n / Math.max(0.5, (now - rate.current.t) / 1000)) // skip the replayed backlog on connect
      rate.current = { n: 0, t: now }
      if (tapeBuf.current.length) { const add = tapeBuf.current.splice(0).reverse(); setTape((t) => [...add, ...t].slice(0, 60)) }
    }, 1000)
    return () => { off(); cancelAnimationFrame(raf); clearInterval(flush); parts.current.forEach((p) => p.el.remove()); parts.current = [] }
  }, [])

  async function open(msg: LiveMsg) {
    const id = msg.data?.event_id
    setInspect({ loading: true, msg })
    if (id) setParams({ event: id }, { replace: true })
    if (!id) return setInspect({ msg, event: { event_type: msg.data?.event_type, payload: msg.data }, derived: [] })
    try { setInspect({ msg, ...(await get(`/api/runs/current/events/${encodeURIComponent(id)}`)) }) } catch { setInspect({ msg, event: { event_id: id, payload: msg.data }, derived: [] }) }
  }
  useEffect(() => {
    const id = params.get('event')
    if (id && !inspect) get(`/api/runs/current/events/${encodeURIComponent(id)}`).then((d) => setInspect(d)).catch(() => setInspect({ error: `Event ${id} is not in the event log (it may belong to an older run).` }))
  }, [])

  // funnel geometry: band half-height ∝ √(records out of each stage), relative to the widest stage
  const outs = STAGES.map((k) => stages[k]?.out ?? 0)
  const maxOut = Math.max(1, ...outs)
  const half = (c: number) => 10 + BAND * Math.sqrt(c / maxOut)
  const band = useMemo(() => {
    const xsC = STAGES.map((_, i) => xs(i) + ST_W / 2)
    const hs = outs.map(half)
    const pts: [number, number][] = [[xs(0) - 30, hs[0]], ...xsC.map((x, i) => [x, hs[i]] as [number, number]), [F_RIGHT + 30, hs[5]]]
    const top = pts.map(([x, h], i) => (i === 0 ? `M${x},${CY - h}` : `C${(pts[i - 1][0] + x) / 2},${CY - pts[i - 1][1]} ${(pts[i - 1][0] + x) / 2},${CY - h} ${x},${CY - h}`)).join(' ')
    const rev = [...pts].reverse()
    const bot = rev.map(([x, h], i) => (i === 0 ? `L${x},${CY + h}` : `C${(rev[i - 1][0] + x) / 2},${CY + rev[i - 1][1]} ${(rev[i - 1][0] + x) / 2},${CY + h} ${x},${CY + h}`)).join(' ')
    return `${top} ${bot} Z`
  }, [outs.join(',')])

  const inRate = (t: string) => kafka?.topics?.[t]?.rate ?? null
  const rejected = useMemo(() => Object.entries<number>(m?.rejected_by_reason ?? {}).sort((a, b) => b[1] - a[1]), [m?.seq])
  const totalOut = Object.values<number>(m?.out_by_topic ?? {}).reduce((a, b) => a + b, 0)
  const supp = counters.suppressed ?? 0
  const suppPct = supp + (counters.out ?? 0) > 0 ? (100 * supp) / (supp + counters.out) : null
  const e2e = STAGES.reduce((a, k) => a + (stages[k]?.timed_with ? 0 : stages[k]?.p95_ms ?? 0), 0)

  return (
    <Shell theme="ops" title="Pipeline X-Ray">
      <div className="xr">
        <header className="xr-h">
          <div>
            <h1>Pipeline X-Ray</h1>
            <p className="muted">Inside <b>fleetpulse-processor</b>, live. The band is how many records each stage passes on; every dot is a real record. Figures are measured by the transform itself and published as <code>pipeline.metrics</code>.</p>
            <div className="xr-meta">
              <span className={`chip pipe-pill ${st?.state ?? 'local'}`} title={st?.reason}><i />{st?.label ?? '…'}</span>
              <CondenseTag runtime={m?.runtime} />
              <span className="mono muted">{m ? `${m.transform_version} · ${m.config_version}` : 'waiting for pipeline.metrics…'}</span>
              <a className="btn" href="https://app.condense.io" target="_blank" rel="noreferrer">Condense UI <ExternalLink size={13} /></a>
            </div>
          </div>
          <dl className="xr-kpis">
            <div><dt>In</dt><dd>{m ? fr(m.in_per_s ?? 0) : '--'}<small>rec/s</small></dd><Spark data={hist.inp} w={84} h={14} color="#7aa7d6" fill={false} /></div>
            <div><dt>Out</dt><dd>{m ? fr(m.out_per_s ?? 0) : '--'}<small>rec/s</small></dd><Spark data={hist.out} w={84} h={14} color="#c9d0d5" fill={false} /></div>
            <div title="Risk results the transform did not re-publish because nothing material changed"><dt>Suppressed</dt><dd>{suppPct != null ? suppPct.toFixed(0) : '--'}<small>%</small></dd><span className="xr-kpi-sub">{fmt(supp)} results</span></div>
            <div><dt>Duplicates</dt><dd>{fmt(counters.duplicates ?? 0)}</dd><span className="xr-kpi-sub">dropped at A</span></div>
            <div><dt>Dead-letter</dt><dd className={counters.rejected ? 'warn' : ''}>{fmt(counters.rejected ?? 0)}</dd><span className="xr-kpi-sub">rejected at B</span></div>
            <div title="Sum of stage p95s (D is timed with C)"><dt>p95 per record</dt><dd>{m ? ms(e2e) : '--'}</dd><span className="xr-kpi-sub">A → F</span></div>
          </dl>
        </header>
        {st && st.state !== 'live' && st.state !== 'local' && <p className="xr-honest"><StateRibbon state={st.state === 'degraded' ? 'stale' : 'unknown'} /> {st.reason}</p>}

        <div className="xr-stage">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="xr-svg" role="img" aria-label="Inside the processor: input topics, stages A to F with record counts, output topics">
            <defs>
              <linearGradient id="xr-band" x1="0" x2="1">
                <stop offset="0" stopColor="#7aa7d6" stopOpacity=".34" /><stop offset=".55" stopColor="#4cc9f0" stopOpacity=".26" /><stop offset="1" stopColor="#c9d0d5" stopOpacity=".3" />
              </linearGradient>
              <linearGradient id="xr-supp" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#9aa2a9" stopOpacity=".22" /><stop offset="1" stopColor="#9aa2a9" stopOpacity="0" /></linearGradient>
              <pattern id="xr-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#141a1f" /></pattern>
            </defs>
            <rect width={W} height={H} fill="url(#xr-grid)" />
            <text x={IN_X} y={34} className="col">Input topics</text>
            <text x={xs(0)} y={34} className="col cdn">Condense · fleetpulse-processor · stages</text>
            <text x={OUT_X} y={34} className="col">Output topics</text>
            <text x={(xs(0) + F_RIGHT) / 2} y={H - 6} textAnchor="middle" className="hint">hover a stage for what it does · click a dot to inspect that record</text>

            {/* transform housing */}
            <rect x={xs(0) - 16} y={MOD_T - 18} width={F_RIGHT - xs(0) + 32} height={MOD_B - MOD_T + 36} rx={12} className="housing" />

            {/* input wires */}
            {INPUTS.map((t, i) => {
              const y = yIn(i)
              return <path key={t} d={`M${IN_X + IN_W},${y} C${IN_X + IN_W + 50},${y} ${xs(0) - 60},${CY} ${xs(0) - 16},${CY}`} className="wire" style={{ stroke: topicColor(t) }} />
            })}
            {/* output wires, weight ∝ share of outputs */}
            {OUTPUTS.map((t, i) => {
              const share = t === 'rejected.v1' ? 0 : (m?.out_by_topic?.[t] ?? 0) / Math.max(1, totalOut)
              return <path key={t} d={`M${F_RIGHT + 16},${CY} C${F_RIGHT + 70},${CY} ${OUT_X - 60},${yOut(i)} ${OUT_X},${yOut(i)}`} className={`wire ${t === 'rejected.v1' ? 'dash' : ''}`} style={{ stroke: topicColor(t), strokeWidth: 1.2 + share * 9 }} />
            })}

            {/* the funnel band and the suppression tail at E */}
            <path d={band} fill="url(#xr-band)" stroke="#4cc9f0" strokeOpacity=".35" />
            {supp > 0 && (() => {
              const x = xs(4) + ST_W / 2, h = half(stages.D?.out ?? 0)
              return <path d={`M${x - 26},${CY + h * 0.55} C${x - 10},${CY + h + 20} ${x + 10},${MOD_B - 34} ${x + 22},${MOD_B - 14} L${x + 34},${MOD_B - 14} C${x + 26},${MOD_B - 40} ${x + 22},${CY + h} ${x + 26},${CY + h * 0.4} Z`} fill="url(#xr-supp)" />
            })()}
            <line x1={xs(0) - 16} x2={F_RIGHT + 16} y1={CY} y2={CY} className="spine" />

            {/* stage modules */}
            {STAGES.map((k, i) => {
              const s = stages[k]
              const x = xs(i)
              const ratio = s && s.in ? s.out / s.in : null
              const delta = ratio == null ? '' : Math.abs(ratio - 1) < 0.005 ? 'passes all' : ratio > 1 ? `×${ratio.toFixed(2)} records` : `−${Math.round((1 - ratio) * 100)}% suppressed`
              const lat = s?.p95_ms
              const latW = lat == null ? 0 : Math.max(3, Math.min(1, (Math.log10(lat) + 3) / 4) * (ST_W - 24))
              const on = hoverStage === k
              return (
                <g key={k} className={`mod ${on ? 'on' : ''}`} onMouseEnter={() => setHoverStage(k)} onMouseLeave={() => setHoverStage(null)}>
                  <title>{`${k} · ${s?.name ?? ''}\n${ABOUT[k]}`}</title>
                  <rect x={x} y={MOD_T} width={ST_W} height={MOD_B - MOD_T} rx={8} className="mod-frame" />
                  <text x={x + 12} y={MOD_T + 26} className="st-k">{k}</text>
                  <text x={x + 34} y={MOD_T + 25} className="st-n">{(s?.name ?? '').replace('window/correlate', 'window').replace('risk/constraints', 'risk')}</text>
                  <text x={x + 12} y={MOD_T + 46} className={`st-d ${ratio != null && ratio < 0.99 ? 'cut' : ratio != null && ratio > 1.01 ? 'grow' : ''}`}>{delta}</text>
                  <rect x={x + ST_W / 2 - 42} y={CY - 25} width={84} height={50} rx={6} className="st-chip" />
                  <text x={x + ST_W / 2} y={CY - 4} textAnchor="middle" className="st-v">{s ? fmt(s.out) : '--'}</text>
                  <text x={x + ST_W / 2} y={CY + 15} textAnchor="middle" className="st-r">{stageRate[k] != null ? `${fr(stageRate[k])}/s` : 'out'}</text>
                  <text x={x + 12} y={MOD_B - 40} className="st-l">p95</text>
                  <text x={x + ST_W - 10} y={MOD_B - 40} textAnchor="end" className="st-p">{s?.timed_with ? `with ${s.timed_with}` : ms(lat)}</text>
                  <rect x={x + 12} y={MOD_B - 30} width={ST_W - 24} height={4} rx={2} className="lat-bg" />
                  {latW > 0 && !s?.timed_with && <rect x={x + 12} y={MOD_B - 30} width={latW} height={4} rx={2} className={`lat ${lat > 1 ? 'slow' : ''}`} />}
                  <text x={x + 12} y={MOD_B - 12} className="st-l">in {s ? fmt(s.in) : '--'}</text>
                </g>
              )
            })}

            {/* dead-letter chute under B */}
            {(() => {
              const x = xs(1) + ST_W / 2
              return (
                <g>
                  <path d={`M${x},${MOD_B} L${x},${H - 40} Q${x},${H - 28} ${x + 12},${H - 28} L${x + 40},${H - 28}`} className="chute" />
                  <text x={x + 48} y={H - 24} className="chute-t">{rejected.length ? `dead-letter → rejected.v1 · ${rejected.slice(0, 3).map(([k, v]) => `${k} ${v}`).join(' · ')}` : 'dead-letter → rejected.v1 · nothing rejected this run'}</text>
                </g>
              )
            })()}
            {supp > 0 && <text x={xs(4) + ST_W / 2 + 40} y={H - 24} className="chute-t">suppressed at E: {fmt(supp)} unchanged results not re-published</text>}

            {/* input topics */}
            {INPUTS.map((t, i) => {
              const y = yIn(i)
              return (
                <g key={t} transform={`translate(${IN_X},${y - 24})`}>
                  <rect width={IN_W} height={48} rx={8} className="pill" />
                  <rect x={0} y={10} width={2.5} height={28} rx={1} fill={topicColor(t)} />
                  <text x={14} y={20} className="pt-l">{t}</text>
                  <text x={14} y={38} className="pt-s">{kafka?.topics?.[t]?.end_offset != null ? `offset ${fmt(kafka.topics[t].end_offset)}` : 'in-process feed'}{inRate(t) != null ? ` · ${fr(inRate(t))}/s` : ''}</text>
                </g>
              )
            })}
            {/* output topics */}
            {OUTPUTS.map((t, i) => {
              const y = yOut(i)
              const n = t === 'rejected.v1' ? counters.rejected ?? 0 : m?.out_by_topic?.[t] ?? 0
              return (
                <g key={t} transform={`translate(${OUT_X},${y - 24})`}>
                  <rect width={OUT_W} height={48} rx={8} className={`pill ${t === 'rejected.v1' ? 'dash' : ''}`} />
                  <rect x={0} y={10} width={2.5} height={28} rx={1} fill={topicColor(t)} />
                  <text x={14} y={20} className="pt-l">{t}</text>
                  <text x={14} y={38} className="pt-s">{fmt(n)} out{topicRate[t] ? ` · ${fr(topicRate[t])}/s` : ''}</text>
                  <text x={OUT_W - 10} y={20} textAnchor="end" className="pt-pct">{t !== 'rejected.v1' && totalOut ? `${Math.round((100 * n) / totalOut)}%` : ''}</text>
                </g>
              )
            })}
            <g ref={layer} />
          </svg>
          {hoverStage && <div className="xr-about"><b>{hoverStage} · {stages[hoverStage]?.name}</b> {ABOUT[hoverStage]}</div>}
        </div>

        <section className="xr-foot">
          <div className="card xr-tape">
            <div className="xr-card-h">
              <h3>Record tape</h3>
              <span className="mono muted">{eps.toFixed(1)} records/s on screen</span>
              <button className="xr-icon" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume tape' : 'Pause tape'} title={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={14} /> : <Pause size={14} />}</button>
            </div>
            <ol>
              {tape.length === 0 && <li className="empty">Waiting for records…</li>}
              {tape.slice(0, 30).map((r) => (
                <li key={r.id + r.tag} className={r.kind} onClick={() => open(r.msg)}>
                  <span className="mono muted">{r.at}</span>
                  <i style={{ background: topicColor(r.topic) }} />
                  <span className="mono t-topic">{r.topic.replace('.v1', '')}</span>
                  <span className="t-title">{r.title}</span>
                  <span className="mono muted t-who">{r.who ?? ''}</span>
                  <em className={`t-tag ${r.tone}`}>{r.tag}</em>
                </li>
              ))}
            </ol>
          </div>

          <div className="card xr-lat">
            <div className="xr-card-h"><h3>Stage latency</h3><span className="muted">p50 bar, p95 tick · log scale</span></div>
            <LatencyChart stages={stages} />
          </div>

          <div className="card xr-dest">
            <div className="xr-card-h"><h3>Where records go</h3></div>
            <ul className="xr-bars">
              {OUTPUTS.filter((t) => t !== 'rejected.v1').map((t) => {
                const n = m?.out_by_topic?.[t] ?? 0
                return <li key={t}><span className="mono"><i style={{ background: topicColor(t) }} />{t}</span><b style={{ width: `${totalOut ? Math.max(n ? 2 : 0, (100 * n) / totalOut) : 0}%`, background: topicColor(t) }} /><em>{fmt(n)}</em></li>
              })}
            </ul>
            <h4>Consumer groups</h4>
            {groups.length ? (
              <ul className="xr-groups">{groups.slice(0, 4).map((g) => <li key={g.group}><span className="mono">{g.group.replace(kafka?.prefix ?? '', '')}</span><em className={g.lag > 1000 ? 'warn' : ''}>lag {fmt(g.lag ?? 0)}</em></li>)}</ul>
            ) : <p className="muted small">Local mode: the processor runs in-process, so there are no broker offsets or lag. With <code>FP_MODE=kafka</code> this lists every consumer group and its lag.</p>}
          </div>
        </section>

        {inspect && (
          <aside className="xr-insp glass" aria-label="Event inspector">
            <header className="glass-h"><h2 className="glass-t">Inspector</h2><button className="btn" aria-label="Close" onClick={() => { setInspect(null); setParams({}, { replace: true }) }}><X size={14} /></button></header>
            <div className="glass-b">
              {inspect.loading ? <div className="skel" style={{ height: 120 }} /> : inspect.error ? <p className="muted">{inspect.error}</p> : (
                <>
                  <p><EvidenceChip id={inspect.event?.event_id ?? '—'} topic={inspect.event?.topic} /> <b>{inspect.event?.event_type}</b> <span className="muted mono">{inspect.event?.topic}</span></p>
                  <div className="xr-diff">
                    <div><h3>As received</h3><pre>{JSON.stringify(inspect.event?.payload?.payload ?? inspect.event?.payload, null, 1)?.slice(0, 2400)}</pre></div>
                    <div><h3>Derived by the transform {inspect.derived?.length ? `(${inspect.derived.length})` : ''}</h3>
                      {inspect.derived?.length ? inspect.derived.slice(0, 2).map((d: any) => (
                        <pre key={d.event_id}>{JSON.stringify({ event_type: d.event_type, event_id: d.event_id, parent_event_ids: d.payload.parent_event_ids,
                          config_version: d.payload.payload?.config_version, risk: d.payload.payload?.risk?.R, reason_codes: d.payload.payload?.reason_codes,
                          lateness_min: d.payload.payload?.lateness_min }, null, 1)}</pre>
                      )) : <p className="muted">{inspect.event?.topic?.startsWith('raw') ? 'No trip state cited this event yet (not every input changes a trip).' : 'This is itself a derived output.'}</p>}
                    </div>
                  </div>
                </>
              )}
            </div>
          </aside>
        )}
      </div>
    </Shell>
  )
}

function LatencyChart({ stages }: { stages: Record<string, any> }) {
  const rows = STAGES.map((k) => ({ k, s: stages[k] }))
  const x = (v: number) => Math.max(0, Math.min(1, (Math.log10(Math.max(v, 0.001)) + 3) / 4)) // 1 µs … 10 ms
  return (
    <div className="xr-latc">
      {rows.map(({ k, s }) => (
        <div key={k} className="lr">
          <b>{k}</b>
          <span className="lr-name">{(s?.name ?? '').replace('window/correlate', 'window').replace('risk/constraints', 'risk')}</span>
          <span className="lr-track">
            {s?.p50_ms != null && !s?.timed_with && <i className="p50" style={{ width: `${x(s.p50_ms) * 100}%` }} />}
            {s?.p95_ms != null && !s?.timed_with && <i className="p95" style={{ left: `${x(s.p95_ms) * 100}%` }} />}
          </span>
          <em>{s?.timed_with ? `with ${s.timed_with}` : s?.p95_ms != null ? ms(s.p95_ms) : k === 'A' ? 'not timed' : '--'}</em>
        </div>
      ))}
      <div className="lr axis"><b /><span /><span className="lr-track ax"><small>1 µs</small><small>10 µs</small><small>0.1 ms</small><small>1 ms</small><small>10 ms</small></span><em /></div>
    </div>
  )
}
