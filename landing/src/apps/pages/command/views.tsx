// Command console views beyond the live map: trips, exceptions, service windows, dispatch, automation, pipeline, copilot.
import { ArrowRight, Bot, Check, Cpu, MapPin, Play, RotateCcw, Send, Square, Undo2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CaseThread } from '../../CaseThread'
import { FreeEvs } from '../../FreeEvs'
import { MapView, type Point } from '../../MapView'
import { bandOf, get, ist, post, usePoll } from '../../api'
import { Ring, Spark, useHistory } from '../../ui'

const z = (s?: string) => (s && !s.endsWith('Z') && !s.includes('+') ? s + 'Z' : s)
const ringColor = (b: string) => (b === 'urgent' ? 'var(--crit)' : b === 'high' ? 'var(--warn)' : b === 'monitor' ? 'var(--sel)' : 'var(--live)')

// ------------------------------------------------------------------ trips
export function Trips({ fleet, toast }: { fleet: any; toast: (s: string) => void }) {
  const trips: any[] = fleet?.trips ?? []
  const [sel, setSel] = useState<string | null>(null)
  const t = trips.find((x) => x.trip_id === sel) ?? trips[0]
  async function approve(c: any) {
    try {
      await post('/api/runs/current/actions', { trip_id: t.trip_id, candidate_id: c.candidate_id, expected_version: t.state_version, action_type: 'accept' })
      toast(`Approved “${c.label}”. Driver and customer views update from the stream.`)
    } catch (e: any) { toast(e.status === 409 ? 'Evidence changed — options refreshed. Choose again.' : 'Not applied.') }
  }
  return (
    <div className="cv-split">
      <div className="card cv-scroll">
        <h3>Deliveries <span className="chip">{trips.length} active</span></h3>
        <table className="tbl">
          <thead><tr><th>Risk</th><th>Delivery</th><th>Vehicle</th><th>Status</th><th>ETA</th><th>Due</th><th>Slack</th><th>Why</th></tr></thead>
          <tbody>
            {trips.map((x) => {
              const b = bandOf(x.risk.R, x.risk.critical)
              return (
                <tr key={x.trip_id} className={t?.trip_id === x.trip_id ? 'on' : ''} onClick={() => setSel(x.trip_id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(x.trip_id)}>
                  <td><Ring value={x.risk.R} size={40} stroke={5} color={ringColor(b)} /></td>
                  <td><b>{x.delivery_id}</b><small>{x.customer}</small></td>
                  <td className="mono">{x.vehicle_id}</td>
                  <td><span className="chip">{x.status.replace('_', ' ')}</span></td>
                  <td className="mono">{ist(x.eta)}</td>
                  <td className="mono">{ist(x.deadline)}</td>
                  <td className={`mono tone-${x.slack_min < 0 ? 'urgent' : x.slack_min < 5 ? 'high' : 'routine'}`}>{x.slack_min > 0 ? '+' : ''}{x.slack_min.toFixed(0)} min</td>
                  <td><div className="codes">{x.reason_codes.slice(0, 3).map((r: string) => <span key={r} className="chip">{r}</span>)}{x.reason_codes.length > 3 && <span className="chip">+{x.reason_codes.length - 3}</span>}</div></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!trips.length && <div className="empty">No active deliveries yet — the scenario is starting.</div>}
      </div>
      <div className="card cv-scroll">
        {t ? <>
          <h3>{t.delivery_id} · options <span className="chip mono">v{t.state_version}</span></h3>
          <div className="rows">
            {t.candidates.map((c: any) => (
              <div key={c.candidate_id} className="row">
                <span className={`chip ${c.feasible ? 'live' : 'crit'}`}>{c.feasible ? `#${c.rank}` : 'no'}</span>
                <div><b>{c.label}</b><small>{c.feasible ? `ETA ${ist(c.eta)} · ${c.lateness_min > 0 ? '+' : ''}${c.lateness_min.toFixed(0)} min · +${c.extra_km} km` : c.rejected_reasons.join(', ')}</small></div>
                {c.feasible && <button className="btn" onClick={() => approve(c)}><Check size={14} />Approve</button>}
              </div>
            ))}
          </div>
          <div className="sec">Case thread</div>
          <CaseThread tripId={t.trip_id} viewer="dispatcher" />
        </> : <div className="empty">Select a delivery.</div>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ service windows (gantt of promise vs forecast)
export function Windows({ fleet, world }: { fleet: any; world: any }) {
  const [first] = useState(() => new Map<string, number>())
  const trips: any[] = fleet?.trips ?? []
  const now = fleet?.sim?.clock_utc ? new Date(fleet.sim.clock_utc).getTime() : Date.now()
  const t0 = now - 10 * 60000, t1 = now + 60 * 60000
  const x = (ms: number) => `${Math.max(0, Math.min(100, ((ms - t0) / (t1 - t0)) * 100))}%`
  const ticks = Array.from({ length: 8 }, (_, i) => t0 + i * 10 * 60000)
  return (
    <div className="grid">
      <div className="card">
        <h3>Service-window forecast · next 60 min <span className="muted" style={{ fontWeight: 500 }}>bar = promised window · band = forecast arrival (80 %)</span></h3>
        <div className="gantt">
          <div className="gantt-axis">{ticks.map((t) => <span key={t} style={{ left: x(t) }}>{ist(new Date(t).toISOString())}</span>)}</div>
          <i className="gantt-now" style={{ left: x(now) }} />
          {trips.map((tr) => {
            const due = new Date(tr.deadline).getTime(), open = due - 35 * 60000
            const [a, b] = (tr.eta_interval ?? [tr.eta, tr.eta]).map((s: string) => new Date(s).getTime())
            const late = tr.lateness_min > 0
            return (
              <div className="gantt-row" key={tr.trip_id}>
                <div className="gantt-lbl"><b>{tr.delivery_id}</b><small>{tr.vehicle_id}</small></div>
                <div className="gantt-track">
                  <span className="gantt-win" style={{ left: x(open), width: `calc(${x(due)} - ${x(open)})` }} />
                  <span className={`gantt-eta ${late ? 'late' : ''}`} style={{ left: x(a), width: `max(6px, calc(${x(b)} - ${x(a)}))` }} />
                </div>
                <div className={`gantt-out mono tone-${late ? (tr.lateness_min > 10 ? 'urgent' : 'high') : 'routine'}`}>{late ? `${tr.lateness_min.toFixed(0)} min late` : 'on time'}</div>
              </div>
            )
          })}
          {!trips.length && <div className="empty">No windows to forecast yet.</div>}
        </div>
      </div>
      <div className="grid g-3">
        {trips.map((tr) => {
          if (!first.has(tr.trip_id)) first.set(tr.trip_id, Math.max(tr.remaining_km, world?.routes?.[tr.vehicle_id]?.distance_km ?? 0))
          const total = first.get(tr.trip_id) || null
          const pct = total ? Math.max(0, Math.min(100, (1 - tr.remaining_km / total) * 100)) : null
          return (
            <div className="card stat" key={tr.trip_id}>
              <h3>Route completion · {tr.delivery_id}</h3>
              <b>{pct != null ? `${pct.toFixed(0)}%` : `${tr.remaining_km.toFixed(1)} km left`}</b>
              <div className="bar" style={{ marginTop: 8 }}><i style={{ width: `${pct ?? 0}%` }} className={tr.lateness_min > 0 ? 'warn' : ''} /></div>
              <small>{tr.remaining_km.toFixed(1)} km to {tr.customer}</small>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ dispatch: promise a window for a new order
export function Dispatch({ toast }: { toast: (s: string) => void }) {
  const [drop, setDrop] = useState<{ lat: number; lon: number }>({ lat: 19.0596, lon: 72.8295 })
  const [svc, setSvc] = useState(6)
  const { data: q, error } = usePoll<any>(`/api/ops/promise?lat=${drop.lat.toFixed(5)}&lon=${drop.lon.toFixed(5)}&service_min=${svc}`, 20000)
  const PRESETS = [{ n: 'Bandra West', lat: 19.0596, lon: 72.8295 }, { n: 'Lower Parel', lat: 18.9953, lon: 72.8306 }, { n: 'Powai', lat: 19.1176, lon: 72.906 }, { n: 'Vashi', lat: 19.0771, lon: 72.9986 }, { n: 'Andheri E', lat: 19.1136, lon: 72.8697 }]
  const pts: Point[] = [{ id: 'drop', lat: drop.lat, lon: drop.lon, kind: 'issue', tone: 'monitor', label: 'New order drop' }]
  return (
    <div className="cv-split">
      <div className="card">
        <h3>Dispatch board · quote a keepable window</h3>
        <div className="seg" style={{ flexWrap: 'wrap', marginBottom: 10 }}>{PRESETS.map((p) => <button key={p.n} className={drop.lat === p.lat ? 'on' : ''} onClick={() => setDrop(p)}><MapPin size={12} /> {p.n}</button>)}</div>
        <label className="field">Service time at the door <input type="range" min={2} max={20} value={svc} onChange={(e) => setSvc(+e.target.value)} /> <b className="mono">{svc} min</b></label>
        <div className="mapbox" style={{ height: 320, marginTop: 10 }}><MapView theme="dark" points={pts} fit={[[drop.lon - 0.05, drop.lat - 0.04], [drop.lon + 0.05, drop.lat + 0.04]]} /></div>
      </div>
      <div className="card cv-scroll">
        {error && <div className="empty">Quote unavailable ({error}).</div>}
        {!q ? <div className="skel" style={{ height: 200 }} /> : <>
          <div className="promise">
            <small>Promise the customer</small>
            <b>{q.window_ist.from}–{q.window_ist.to}</b>
            <span>best vehicle <span className="mono">{q.best_vehicle}</span> · quoted {q.quoted_at_ist} IST</span>
          </div>
          <p className="muted" style={{ fontSize: 12.5 }}>{q.uncertainty_note}</p>
          <div className="sec">Assign a free EV</div>
          <FreeEvs lat={drop.lat} lon={drop.lon} place={PRESETS.find((p) => p.lat === drop.lat)?.n ?? 'New order'} window={`${q.window_ist.from}–${q.window_ist.to}`} onToast={toast} limit={5} />
          <div className="sec">Every committed vehicle considered</div>
          <div className="rows">
            {q.options.map((o: any) => (
              <div key={o.vehicle_id} className="row">
                <span className={`chip ${o.feasible ? 'live' : 'crit'}`}>{o.vehicle_id}</span>
                <div>{o.feasible ? <b>{o.minutes.toFixed(0)} min · {o.road_km} km{o.busy ? ' · after current drop' : ''}</b> : <b>Not feasible</b>}<small>{o.feasible ? `route ${o.route_source}` : o.rejected_because.join('; ')}</small></div>
                {o.vehicle_id === q.best_vehicle ? <span className="chip live">best</span> : <span />}
              </div>
            ))}
          </div>
        </>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ automation center
export function Automation({ toast }: { toast: (s: string) => void }) {
  const { data } = usePoll<any>('/api/automation/runs', 3000, ['automation'])
  const { data: policy } = usePoll<any[]>('/api/automation/policy', 600000)
  async function decide(id: number, decision: string) {
    try { await post(`/api/automation/runs/${id}`, { decision, actor_alias: 'supervisor-1' }); toast(`${decision} → published to workflow.v1`) } catch (e: any) { toast(`Not applied: ${e.body?.detail ?? e.status}`) }
  }
  const items: any[] = data?.items ?? []
  const TIERS = ['autonomous', 'auto_with_undo', 'human_approval', 'prohibited']
  return (
    <div className="cv-split">
      <div className="card cv-scroll">
        <h3>Decisions this run <span className="codes">{Object.entries<number>(data?.summary ?? {}).map(([k, v]) => <span key={k} className="chip">{k.replace('_', ' ')} {v}</span>)}</span></h3>
        <div className="rows">
          {items.map((a) => (
            <div key={a.id} className="row">
              <span className={`chip ${a.status === 'pending_approval' ? 'warn' : a.status === 'undo_window' ? 'live' : ''}`}>{a.status.replace('_', ' ')}</span>
              <div><b>{a.summary}</b><small>{a.title} · {a.tier.replace(/_/g, ' ')} · {a.party}{a.decided_by ? ` · by ${a.decided_by}` : ''}</small></div>
              <div className="codes">
                {a.status === 'pending_approval' && <><button className="btn primary" onClick={() => decide(a.id, 'approve')}><Check size={14} />Approve</button><button className="btn" onClick={() => decide(a.id, 'reject')}><X size={14} /></button></>}
                {a.status === 'undo_window' && <button className="btn" onClick={() => decide(a.id, 'undo')}><Undo2 size={14} />Undo</button>}
              </div>
            </div>
          ))}
          {!items.length && <div className="empty">No automations have fired in this run yet.</div>}
        </div>
      </div>
      <div className="card cv-scroll">
        <h3>Policy · who may act without a human</h3>
        {TIERS.map((tier) => (
          <div key={tier}>
            <div className="sec">{tier.replace(/_/g, ' ')}</div>
            <div className="rows">{(policy ?? []).filter((p) => p.tier === tier).map((p) => (
              <div key={p.key} className="row" style={{ gridTemplateColumns: '1fr' }}><div><b>{p.title}</b><small>{p.why_tier}{p.escalates_to_human_on?.length ? ` · escalates on ${p.escalates_to_human_on.join(', ')}` : ''}</small></div></div>
            ))}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ live pipeline (Condense / Kafka topology)
export function Pipeline({ health }: { health: any }) {
  const k = health?.kafka, c = health?.sim?.counters ?? {}
  const prod = useHistory(k?.produced), cons = useHistory(k?.consumed)
  const d = (h: number[]) => h.slice(1).map((v, i) => Math.max(0, v - h[i]))
  const RAW = ['raw.vehicle.v1', 'raw.ops.v1', 'raw.infra.v1', 'raw.context.v1']
  const OUT = ['state.v1', 'alerts.v1', 'rejected.v1']
  const APP = ['workflow.v1', 'ml.v1']
  const { data: q } = usePoll<any>('/api/quality', 5000)
  return (
    <div className="grid">
      <div className="grid g-4">
        <div className="card stat"><h3>Produced to Kafka</h3><b>{k?.produced?.toLocaleString() ?? '—'}</b><Spark data={d(prod).length > 1 ? d(prod) : [0, 0]} w={200} h={30} /></div>
        <div className="card stat"><h3>Consumed by app</h3><b>{k?.consumed?.toLocaleString() ?? '—'}</b><Spark data={d(cons).length > 1 ? d(cons) : [0, 0]} w={200} h={30} color="var(--sel)" /></div>
        <div className="card stat"><h3>Processor in → out</h3><b>{c.in ?? 0} → {c.out ?? 0}</b><small>{c.duplicates ?? 0} duplicates · {c.rejected ?? 0} rejected</small></div>
        <div className="card stat"><h3>Errors</h3><b className={k?.errors ? 'tone-urgent' : ''}>{k?.errors ?? 0}</b><small>{k ? (k.connected ? `connected · prefix ${k.prefix}` : 'disconnected') : 'local mode'}</small></div>
      </div>
      <div className="card">
        <h3>Topology · 9 of 10 topics on Condense <span className="chip live">{k ? 'Condense Kafka' : 'local'}</span></h3>
        <div className="topo">
          <div className="topo-col"><small>Producers</small>{['Telematics / CAN', 'Ops & bays', 'Infra & chargers', 'Open-Meteo live'].map((s) => <div key={s} className="topo-node">{s}</div>)}</div>
          <ArrowRight className="topo-arrow" />
          <div className="topo-col"><small>Raw topics</small>{RAW.map((s) => <div key={s} className="topo-node t mono"><i className="flow" />{s}</div>)}</div>
          <ArrowRight className="topo-arrow" />
          <div className="topo-col"><small>Condense transform</small><div className="topo-node core"><Cpu size={16} /> fleetpulse-processor<small>validate · dedupe · fuse · risk · options</small></div></div>
          <ArrowRight className="topo-arrow" />
          <div className="topo-col"><small>Outputs</small>{OUT.map((s) => <div key={s} className="topo-node t mono"><i className="flow" />{s}</div>)}</div>
          <ArrowRight className="topo-arrow" />
          <div className="topo-col"><small>App + workflow</small><div className="topo-node">FastAPI projector</div>{APP.map((s) => <div key={s} className="topo-node t mono"><i className="flow" />{s}</div>)}</div>
        </div>
      </div>
      <div className="grid g-3">
        <div className="card stat"><h3>Ingest → projection p95</h3><b>{q?.latency_ms?.ingest_to_projection_p95 != null ? `${Math.round(q.latency_ms.ingest_to_projection_p95)} ms` : '—'}</b><small>SLO {q?.latency_ms?.slo_p95_ms ?? 3000} ms · {q?.latency_ms?.samples ?? 0} samples</small></div>
        <div className="card stat"><h3>Rejected rate</h3><b>{q ? `${(q.data_quality.rejected_rate * 100).toFixed(1)}%` : '—'}</b><small>malformed events go to rejected.v1, never dropped silently</small></div>
        <div className="card stat"><h3>Duplicate rate</h3><b>{q ? `${(q.data_quality.duplicate_rate * 100).toFixed(1)}%` : '—'}</b><small>idempotent by event_id</small></div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ live demo + scenario controls
export function DemoBar({ health, toast }: { health: any; toast: (s: string) => void }) {
  const { data: demo } = usePoll<any>('/api/ops/demo', 2000, ['narration'])
  const s = health?.sim
  const op = async (body: any, msg: string) => { try { await post('/api/sim', body); toast(msg) } catch { toast('Simulator unavailable') } }
  return (
    <div className="demo-bar">
      {demo?.running
        ? <button className="btn danger" onClick={() => post('/api/ops/demo/stop').then(() => toast('Demo stopped'))}><Square size={14} />Stop demo {demo.step}/{demo.total}</button>
        : <button className="btn primary" onClick={() => post('/api/ops/demo/start').then(() => toast('Live demo started — narrated scenario'))}><Play size={14} />Live demo</button>}
      <button className="btn" onClick={() => op({ op: s?.paused ? 'resume' : 'pause' }, s?.paused ? 'Resumed' : 'Paused')}>{s?.paused ? <Play size={14} /> : <Square size={14} />}{s?.paused ? 'Resume' : 'Pause'}</button>
      <button className="btn" onClick={() => op({ op: 'reset' }, 'New run started')}><RotateCcw size={14} />New run</button>
      <div className="seg">{[1, 4, 10].map((v) => <button key={v} className={s?.speed === v ? 'on' : ''} onClick={() => op({ op: 'speed', value: v }, `Speed ×${v}`)}>×{v}</button>)}</div>
      <div className="demo-prog"><div className="bar"><i style={{ width: `${(s?.progress ?? 0) * 100}%` }} /></div><small className="mono">{s?.run_id} · {Math.round((s?.progress ?? 0) * 100)}%{s?.finished ? ' · restarting soon' : ''}</small></div>
    </div>
  )
}

// ------------------------------------------------------------------ Ask FleetPulse (tool-using copilot over live state)
export function Copilot({ onClose }: { onClose: () => void }) {
  const [msgs, setMsgs] = useState<{ role: string; text: string; trace?: any[] }[]>([])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const SUGG = ['Which delivery is most at risk and what should I do?', 'Why is EV-07 flagged?', 'Which vans need charging tonight?']
  async function ask(text: string) {
    if (!text.trim()) return
    setMsgs((m) => [...m, { role: 'user', text }]); setQ(''); setBusy(true)
    try {
      const r: any = await post('/api/ai/copilot', { question: text, history: msgs.map((m) => ({ role: m.role, content: m.text })) })
      setMsgs((m) => [...m, { role: 'assistant', text: r.answer, trace: r.trace }])
    } catch { setMsgs((m) => [...m, { role: 'assistant', text: 'Copilot unavailable right now.' }]) } finally { setBusy(false) }
  }
  const rendered = useMemo(() => msgs, [msgs])
  return (
    <aside className="copilot" aria-label="Ask FleetPulse">
      <header><Bot size={16} /><b>Ask FleetPulse</b><span className="muted">answers from live state, with the tools it used</span><button className="btn" onClick={onClose} aria-label="Close"><X size={14} /></button></header>
      <div className="copilot-body">
        {!rendered.length && <div className="rows">{SUGG.map((s) => <button key={s} className="row" style={{ gridTemplateColumns: '1fr auto', textAlign: 'left', border: 0 }} onClick={() => ask(s)}>{s}<ArrowRight size={14} /></button>)}</div>}
        {rendered.map((m, k) => (
          <div key={k} className={`msg ${m.role}`}>
            <div className="msg-text">{m.text.split('\n').map((l, i) => <p key={i}>{l.replace(/\*\*/g, '')}</p>)}</div>
            {m.trace?.length ? <small className="mono muted">tools: {m.trace.map((t) => t.tool).join(' → ')}</small> : null}
          </div>
        ))}
        {busy && <div className="skel" style={{ height: 40 }} />}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(q) }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about any delivery, van or decision…" aria-label="Question" /><button className="btn primary" disabled={busy}><Send size={14} /></button></form>
    </aside>
  )
}
export { get }
