// Pipeline X-Ray (UI-UX-SPEC §5.5): the real pipeline as a live swimlane. One particle per real event
// (sampled above ~50/s), stage panels fed by the transform's own pipeline.metrics, topic offsets and
// consumer-group lag from Kafka. Click a particle (or open /xray?event=ID) to inspect raw vs derived.
import { ExternalLink, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Shell } from '../Shell'
import { get, onLive, usePoll, type LiveMsg } from '../api'
import { CondenseTag, EvidenceChip, StateRibbon, topicColor } from '../kit'
import './xray.css'

const W = 1600, H = 720
const INPUTS = ['raw.vehicle.v1', 'raw.ops.v1', 'raw.infra.v1', 'raw.context.v1']
const OUTPUTS = ['state.v1', 'alerts.v1', 'workflow.v1', 'ml.v1', 'rejected.v1']
const STAGES = ['A', 'B', 'C', 'D', 'E', 'F']
const SOURCES = [
  { id: 'gen', label: 'Synthetic fleet', sub: '41 vans · generator' },
  { id: 'apps', label: 'Driver & customer apps', sub: 'reports · reschedules' },
  { id: 'partners', label: 'Partner clones', sub: 'partner.* replies' },
  { id: 'meteo', label: 'Open-Meteo (live)', sub: 'weather · AQI' },
]
const SRC_FOR: Record<string, number> = { 'raw.vehicle.v1': 0, 'raw.ops.v1': 1, 'raw.infra.v1': 0, 'raw.context.v1': 3 }
const yIn = (i: number) => 170 + i * 125
const yOut = (i: number) => 140 + i * 110
const xStage = (i: number) => 575 + i * 92
const CY = 360, X_SRC = 40, X_IN = 330, X_OUT = 1205, X_GRP = 1400

type P = { el: SVGCircleElement; pts: [number, number][]; t0: number; dur: number; msg: LiveMsg; fall?: boolean }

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

export default function Xray() {
  const { data } = usePoll<any>('/api/pipeline/live', 2000)
  const [params, setParams] = useSearchParams()
  const [inspect, setInspect] = useState<any | null>(null)
  const layer = useRef<SVGGElement>(null)
  const parts = useRef<P[]>([])
  const rate = useRef({ n: 0, t: performance.now() })
  const [eps, setEps] = useState(0)
  const counts = useRef<Record<string, number>>({})
  const [, force] = useState(0)

  const m = data?.metrics?.payload
  const st = data?.status
  const kafka = data?.kafka
  const groups: any[] = kafka?.groups ?? []
  const runtime = m?.runtime

  // ---- particles from the live stream
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const spawn = (msg: LiveMsg) => {
      const g = layer.current
      if (!g) return
      const now = performance.now()
      rate.current.n++
      const topic: string = msg.data?.topic ?? (msg.type === 'trip' ? 'state.v1' : msg.type === 'alert' ? 'alerts.v1' : msg.type === 'rejected' ? 'rejected.v1' : '')
      counts.current[topic] = (counts.current[topic] ?? 0) + 1
      if (parts.current.length > 90 || reduce) return // sample: never more than ~90 in flight
      let pts: [number, number][] = []
      let fall = false
      if (msg.type === 'input') {
        const i = Math.max(0, INPUTS.indexOf(topic))
        const s = SRC_FOR[topic] ?? 0
        pts = [[X_SRC + 210, yIn(s) - 10], [X_IN, yIn(i)], [X_IN + 150, yIn(i)], [xStage(0) - 40, CY], ...STAGES.map((_, k) => [xStage(k), CY] as [number, number])]
      } else if (msg.type === 'rejected') {
        pts = [[xStage(1), CY], [xStage(1), CY + 90], [X_OUT, yOut(4)]]
        fall = true
      } else if (['trip', 'alert', 'hazard', 'pipeline'].includes(msg.type)) {
        const o = Math.max(0, OUTPUTS.indexOf(topic || 'state.v1'))
        const gi = Math.max(0, groups.findIndex((x) => x.lag_by_topic && topic in x.lag_by_topic))
        pts = [[xStage(5), CY], [xStage(5) + 70, CY], [X_OUT, yOut(o)], [X_OUT + 140, yOut(o)], [X_GRP, 160 + gi * 70]]
      } else return
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      el.setAttribute('r', msg.type === 'alert' ? '6' : '4')
      el.setAttribute('fill', msg.type === 'input' ? topicColor(topic) : topicColor(topic || 'state.v1'))
      el.setAttribute('class', `pt ${fall ? 'rej' : ''}`)
      el.addEventListener('click', () => open(msg))
      g.appendChild(el)
      parts.current.push({ el, pts, t0: now, dur: fall ? 1400 : 1900 + Math.random() * 500, msg, fall })
    }
    const off = onLive(spawn)
    let raf = 0
    const tick = () => {
      const now = performance.now()
      parts.current = parts.current.filter((p) => {
        const f = (now - p.t0) / p.dur
        if (f >= 1) { p.el.remove(); return false }
        const [x, y] = lerpPath(p.pts, f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2)
        p.el.setAttribute('cx', x.toFixed(1))
        p.el.setAttribute('cy', y.toFixed(1))
        p.el.setAttribute('opacity', String(f > 0.85 ? (1 - f) / 0.15 : 1))
        return true
      })
      if (now - rate.current.t > 1000) { setEps(rate.current.n / ((now - rate.current.t) / 1000)); rate.current = { n: 0, t: now }; force((x) => x + 1) }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { off(); cancelAnimationFrame(raf); parts.current.forEach((p) => p.el.remove()); parts.current = [] }
  }, [groups.length])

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

  const topicStat = (t: string) => kafka?.topics?.[t]?.end_offset
  const stage = (k: string) => m?.stages?.[k]
  const rejected = useMemo(() => Object.entries<number>(m?.rejected_by_reason ?? {}).sort((a, b) => b[1] - a[1]), [m?.seq])

  return (
    <Shell theme="ops" title="Pipeline X-Ray">
      <div className="xr">
        <header className="xr-h">
          <div>
            <h1>Pipeline X-Ray</h1>
            <p className="muted">Every dot is a real record moving through the stream right now. Stage numbers are measured by the transform itself and published as <code>pipeline.metrics</code>.</p>
          </div>
          <div className="xr-meta">
            <span className={`chip pipe-pill ${st?.state ?? 'local'}`} title={st?.reason}><i />{st?.label ?? '…'}</span>
            <CondenseTag runtime={runtime} />
            <span className="mono muted">{eps.toFixed(1)} events/s on screen</span>
            <a className="btn" href="https://app.condense.io" target="_blank" rel="noreferrer">Condense UI <ExternalLink size={13} /></a>
          </div>
        </header>
        {st && st.state !== 'live' && <p className="xr-honest"><StateRibbon state={st.state === 'degraded' ? 'stale' : 'unknown'} /> {st.reason}</p>}

        <div className="xr-stage">
          <svg viewBox={`0 0 ${W} ${H}`} className="xr-svg" role="img" aria-label="Pipeline swimlane: sources, input topics, transform stages A to F, output topics, consumer groups">
            <defs>
              <linearGradient id="cdn" x1="0" x2="1"><stop offset="0" stopColor="#8b7bff" stopOpacity=".16" /><stop offset="1" stopColor="#8b7bff" stopOpacity=".06" /></linearGradient>
            </defs>
            {/* column labels */}
            {[['Sources', X_SRC], ['Input topics', X_IN], ['Output topics', X_OUT], ['Consumer groups', X_GRP]].map(([l, x]) => <text key={l as string} x={x as number} y={64} className="col">{l}</text>)}

            <g ref={layer} />
            {/* sources */}
            {SOURCES.map((s, i) => (
              <g key={s.id} transform={`translate(${X_SRC},${yIn(i) - 34})`}>
                <rect width={210} height={50} rx={10} className="node" />
                <text x={14} y={22} className="n1">{s.label}</text><text x={14} y={39} className="n2">{s.sub}</text>
              </g>
            ))}
            {/* input topics */}
            {INPUTS.map((t, i) => (
              <g key={t}>
                <path d={`M${X_IN + 150} ${yIn(i)} C ${X_IN + 210} ${yIn(i)}, ${xStage(0) - 90} ${CY}, ${xStage(0) - 40} ${CY}`} className="wire" style={{ stroke: topicColor(t) }} />
                <g transform={`translate(${X_IN},${yIn(i) - 18})`}>
                  <rect width={150} height={36} rx={18} className="pill" style={{ stroke: topicColor(t) }} />
                  <circle cx={18} cy={18} r={5} fill={topicColor(t)} />
                  <text x={30} y={23} className="pt-l">{t.replace('.v1', '')}</text>
                </g>
                <text x={X_IN + 6} y={yIn(i) + 34} className="n2">{topicStat(t) != null ? `offset ${topicStat(t).toLocaleString('en-IN')}` : `${counts.current[t] ?? 0} seen`}</text>
              </g>
            ))}

            {/* Condense frame */}
            <rect x={xStage(0) - 70} y={120} width={xStage(5) - xStage(0) + 140} height={480} rx={22} fill="url(#cdn)" className="cdn-frame" />
            <text x={xStage(0) - 50} y={150} className="cdn-t">CONDENSE · fleetpulse-processor</text>
            <text x={xStage(0) - 50} y={170} className="n2">{m ? `${m.transform_version} · config ${m.config_version} · runtime ${m.runtime}` : 'waiting for pipeline.metrics…'}</text>
            <line x1={xStage(0) - 40} y1={CY} x2={xStage(5) + 70} y2={CY} className="spine" />
            {STAGES.map((k, i) => {
              const s = stage(k)
              return (
                <g key={k} transform={`translate(${xStage(i) - 40},${CY - 120})`}>
                  <rect width={80} height={240} rx={14} className="stage" />
                  <text x={40} y={30} className="st-k">{k}</text>
                  <text x={40} y={50} className="st-n">{s?.name ?? ''}</text>
                  <text x={40} y={170} className="st-v">{s ? s.out.toLocaleString('en-IN') : '—'}</text>
                  <text x={40} y={186} className="st-s">out</text>
                  <text x={40} y={214} className="st-p">{s?.p95_ms != null ? `p95 ${s.p95_ms < 1 ? s.p95_ms.toFixed(2) : s.p95_ms.toFixed(1)} ms` : k === 'D' ? 'timed with C' : ''}</text>
                </g>
              )
            })}
            <text x={xStage(1)} y={CY + 150} className="n2" textAnchor="middle">{rejected.length ? `rejected: ${rejected.map(([k, v]) => `${k} ${v}`).join(' · ')}` : 'no rejects yet'}</text>

            {/* output topics */}
            {OUTPUTS.map((t, i) => (
              <g key={t}>
                <path d={`M${xStage(5) + 70} ${CY} C ${xStage(5) + 130} ${CY}, ${X_OUT - 60} ${yOut(i)}, ${X_OUT} ${yOut(i)}`} className={`wire ${t === 'rejected.v1' ? 'dash' : ''}`} style={{ stroke: topicColor(t) }} />
                <g transform={`translate(${X_OUT},${yOut(i) - 18})`}>
                  <rect width={140} height={36} rx={18} className={`pill ${t === 'rejected.v1' ? 'dash' : ''}`} style={{ stroke: topicColor(t) }} />
                  <circle cx={18} cy={18} r={5} fill={topicColor(t)} />
                  <text x={30} y={23} className="pt-l">{t.replace('.v1', '')}</text>
                </g>
                <text x={X_OUT + 6} y={yOut(i) + 34} className="n2">{topicStat(t) != null ? `offset ${topicStat(t).toLocaleString('en-IN')}` : `${m?.out_by_topic?.[t] ?? counts.current[t] ?? 0} out`}</text>
              </g>
            ))}

            {/* consumer groups */}
            {(groups.length ? groups : [{ group: 'in-process projector', members: 1, lag: 0, local: true }]).slice(0, 8).map((g, i) => {
              const lagF = Math.min(1, (g.lag ?? 0) / 5000)
              return (
                <g key={g.group} transform={`translate(${X_GRP},${160 + i * 70 - 22})`}>
                  <rect width={180} height={50} rx={10} className="node" />
                  <text x={12} y={20} className="n1">{g.group.replace(kafka?.prefix ?? '', '')}</text>
                  <text x={12} y={37} className="n2">{g.local ? 'local mode' : `${g.members} member${g.members === 1 ? '' : 's'} · lag ${(g.lag ?? 0).toLocaleString('en-IN')}`}</text>
                  <rect x={12} y={42} width={156} height={3} rx={1.5} className="lag-bg" />
                  <rect x={12} y={42} width={156 * lagF} height={3} rx={1.5} fill={lagF > 0.2 ? 'var(--warn)' : 'var(--live)'} />
                </g>
              )
            })}
          </svg>
        </div>

        <footer className="xr-f">
          {INPUTS.concat(OUTPUTS).map((t) => <span key={t}><i style={{ background: topicColor(t) }} />{t}</span>)}
          <span className="muted">Click a dot to inspect it. Particles are sampled above ~90 in flight.</span>
        </footer>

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
