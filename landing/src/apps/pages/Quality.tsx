// /quality: the dead-letter stream as an instrument. Stage B of fleetpulse-processor rejects malformed records to
// rejected.v1; the fleetpulse-quality transform (a Condense transform) scores every source from that stream and raises
// schema-drift alerts. This console shows every source (clean ones too), a source × error-code matrix, health over
// time with drift markers, the exact data contract stage B enforces, and a test that proves the path end to end.
import { AlertTriangle, CheckCircle2, FileCheck2, FlaskConical, GitBranch, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Shell } from '../Shell'
import { onLive, post, usePoll } from '../api'
import { CondenseTag, pushToast, StateRibbon, topicColor } from '../kit'
import { monotonePath, Ring } from '../ui'
import './streamops.css'
import './quality.css'

const KIND: Record<string, string> = { first_failure: 'First failure', new_error_code: 'New error code', new_payload_shape: 'New payload shape' }
const KIND_HELP: [string, string][] = [
  ['First failure', 'a source that has never been rejected starts failing'],
  ['New error code', 'a source fails for a reason it never failed for before'],
  ['New payload shape', 'a rejected record arrives with a key set never seen for that source'],
]
const CODES = ['MISSING_FIELD', 'BAD_TYPE', 'OUT_OF_RANGE', 'OVER_CAPACITY', 'BAD_ENUM', 'BAD_TIME', 'UNKNOWN_VERSION', 'OUT_OF_REGION']
const SHORT: Record<string, string> = { MISSING_FIELD: 'missing', BAD_TYPE: 'type', OUT_OF_RANGE: 'range', OVER_CAPACITY: 'capacity', BAD_ENUM: 'enum', BAD_TIME: 'time', UNKNOWN_VERSION: 'version', OUT_OF_REGION: 'region' }
const hm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour12: false, timeZone: 'Asia/Kolkata' }) : '--')
const fmt = (n: number | null | undefined) => (n == null ? '--' : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}k` : n.toLocaleString('en-IN'))
const tone = (h: number) => (h >= 95 ? 'var(--live)' : h >= 80 ? 'var(--warn)' : 'var(--crit)')

export default function Quality() {
  const { data } = usePoll<any>('/api/stream-quality', 3000, ['drift', 'quality'])
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState<string | null>(null)
  const [tab, setTab] = useState<'drift' | 'contract'>('drift')
  const [pick, setPick] = useState<string | null>(null)
  const [probe, setProbe] = useState<{ before: Record<string, number>; at: number } | null>(null)
  useEffect(() => onLive((m) => {
    if (m.type === 'drift') { setFresh(m.data.drift_id); setTab('drift'); pushToast(`Schema drift: ${m.data.summary}`, 'var(--warn)') }
  }), [])
  const s = data?.scorecard
  const tf = data?.transform
  const sources: any[] = data?.sources ?? []
  const codes: Record<string, number> = data?.codes ?? {}
  const drifts: any[] = data?.drifts ?? []
  const health = s?.overall_health
  const clean = sources.filter((x) => !x.rejected_window).length
  const maxIn = Math.max(1, ...sources.map((x) => x.inputs))
  const contract = data?.contract
  const selected = pick ?? sources.find((x) => x.rejected_total)?.source_event_type ?? 'vehicle.gps'
  const extraCodes = Object.keys(codes).filter((c) => !CODES.includes(c))
  const cols = [...CODES, ...extraCodes]

  const inject = async () => {
    setBusy(true)
    setProbe({ before: { ...codes }, at: Date.now() })
    try { await post('/api/stream-quality/inject'); pushToast('Four malformed records sent into the raw topics', 'var(--sel)') } finally { setTimeout(() => setBusy(false), 1500) }
  }
  // each expected code counts as caught once the scorecard shows more of it than before the test
  const caught = (code: string, i: number) => {
    if (!probe) return null
    const need = (data?.inject_preview ?? []).slice(0, i + 1).filter((p: any) => p.expect === code).length
    return (codes[code] ?? 0) - (probe.before[code] ?? 0) >= need
  }
  const allCaught = probe && (data?.inject_preview ?? []).every((p: any, i: number) => caught(p.expect, i))

  return (
    <Shell theme="ops" title="Data quality">
      <div className="qa">
        <header className="qa-h">
          <div>
            <h1>Data quality</h1>
            <p className="muted">Stage B of the processor dead-letters anything that breaks the data contract. The <b>fleetpulse-quality</b> transform reads that stream, scores every source, and raises an alert the moment a source starts failing in a way it never did before.</p>
            <div className="so-tags">
              <StateRibbon state={tf?.state === 'live' ? 'live' : 'unknown'}>{tf?.runtime ?? 'waiting'}</StateRibbon>
              <CondenseTag runtime={tf?.runtime} />
              <span className="mono muted">rejected.v1 + state.v1 → state.v1 + alerts.v1</span>
            </div>
          </div>
        </header>

        <section className="qa-kpis card">
          <div className="qa-ring">
            <Ring value={health ?? 0} size={76} stroke={8} color={health == null ? 'var(--faint)' : tone(health)} label={health == null ? '--' : String(health)} />
            <div><small>Pipeline health</small><p>100 minus 10 points per 1 % of inputs rejected</p></div>
          </div>
          <dl>
            <div><dt>Inputs checked</dt><dd>{fmt(s?.inputs_total)}</dd><span>by stage B</span></div>
            <div><dt>Dead-lettered</dt><dd className={s?.rejected_total ? 'warn' : ''}>{fmt(s?.rejected_total)}</dd><span>to rejected.v1</span></div>
            <div><dt>Reject rate</dt><dd>{s?.reject_rate != null ? `${(s.reject_rate * 100).toFixed(2)}` : '--'}<small>%</small></dd><span>of all inputs</span></div>
            <div><dt>Sources clean</dt><dd className={sources.length && clean < sources.length ? 'warn' : 'ok'}>{sources.length ? `${clean}/${sources.length}` : '--'}</dd><span>no rejects in 5 min</span></div>
            <div><dt>Drift alerts</dt><dd className={drifts.length ? 'warn' : ''}>{drifts.length}</dd><span>this run</span></div>
            <div><dt>Transform p95</dt><dd>{tf?.payload?.p95_ms != null ? tf.payload.p95_ms.toFixed(3) : '--'}<small>ms</small></dd><span>{tf?.payload?.transform_version ?? 'per record'}</span></div>
          </dl>
        </section>

        <div className="qa-main">
          <div className="qa-left">
            <section className="card qa-hist">
              <div className="qa-card-h"><h3><ShieldCheck size={14} />Health over time</h3><span className="muted">one point per scorecard (every 10 s) · amber ticks are drift alerts</span></div>
              <HealthChart history={data?.history ?? []} drifts={drifts} />
            </section>

            <section className="card qa-matrix">
              <div className="qa-card-h"><h3><FileCheck2 size={14} />Sources × error codes</h3><span className="muted">every input type the pipeline has seen · click a row for its contract</span></div>
              <div className="qa-table">
                <table>
                  <thead>
                    <tr>
                      <th>Source</th><th className="num">Checked</th><th>Health</th>
                      {cols.map((c) => <th key={c} className="code" title={contract?.codes?.[c] ?? c}>{SHORT[c] ?? c.toLowerCase()}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {!sources.length && <tr><td colSpan={3 + cols.length} className="empty">Waiting for the first records…</td></tr>}
                    {sources.map((x) => (
                      <tr key={x.source_event_type} className={`${x.drifting ? 'drift' : ''} ${selected === x.source_event_type ? 'on' : ''}`} onClick={() => { setPick(x.source_event_type); setTab('contract') }}>
                        <td><span className="qa-src"><i style={{ background: topicColor(x.topic ?? '') }} /><span className="mono">{x.source_event_type}</span>{x.drifting && <AlertTriangle size={12} className="warn" />}</span></td>
                        <td className="num"><span className="qa-inbar"><b style={{ width: `${(100 * x.inputs) / maxIn}%` }} /></span><span className="mono">{fmt(x.inputs)}</span></td>
                        <td><span className="qa-health"><b style={{ width: `${x.health}%`, background: tone(x.health) }} /></span><span className="mono qa-hv">{x.health}</span></td>
                        {cols.map((c) => {
                          const n = x.reasons?.[c] ?? 0
                          return <td key={c} className="code"><span className={`cell ${n ? 'hit' : ''}`} style={n ? { opacity: 0.45 + Math.min(0.55, n / 8) } : undefined} title={n ? `${n} × ${c}` : `no ${c}`}>{n || ''}</span></td>
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <div className="qa-right">
            <section className="card qa-test">
              <div className="qa-card-h">
                <h3><FlaskConical size={14} />Prove the path</h3>
                <button className="btn primary" onClick={inject} disabled={busy}><FlaskConical size={14} />{busy ? 'Sending…' : 'Inject malformed batch'}</button>
              </div>
              <p className="muted small">Sends four broken records through the real raw topics. Each should be caught by stage B with the code shown, land on rejected.v1, and be scored here.</p>
              <ol className="qa-probe">
                {(data?.inject_preview ?? []).map((p: any, i: number) => {
                  const ok = caught(p.expect, i)
                  return (
                    <li key={i} className={ok ? 'ok' : probe ? 'wait' : ''}>
                      <span className="mono">{p.event_type}</span><span className="muted">{p.what}</span>
                      <em className="mono">{p.expect}</em>
                      <span className="qa-mark">{ok ? <CheckCircle2 size={14} /> : probe ? <span className="dot" /> : null}</span>
                    </li>
                  )
                })}
              </ol>
              {allCaught && <p className="qa-verdict"><CheckCircle2 size={14} />All four caught and scored. Nothing malformed reached a trip.</p>}
            </section>

            <section className="card qa-tabs">
              <div className="qa-tabbar" role="tablist">
                <button role="tab" aria-selected={tab === 'drift'} className={tab === 'drift' ? 'on' : ''} onClick={() => setTab('drift')}><GitBranch size={13} />Drift alerts<b>{drifts.length}</b></button>
                <button role="tab" aria-selected={tab === 'contract'} className={tab === 'contract' ? 'on' : ''} onClick={() => setTab('contract')}><FileCheck2 size={13} />Data contract</button>
              </div>
              {tab === 'drift' ? (
                <div className="qa-tab-body">
                  {!drifts.length && (
                    <div className="qa-empty">
                      <p>No drift this run. The transform raises one alert per new failure pattern, never one per bad record:</p>
                      <ul>{KIND_HELP.map(([k, v]) => <li key={k}><b>{k}</b><span className="muted">{v}</span></li>)}</ul>
                    </div>
                  )}
                  <ol className="so-tl">
                    {drifts.map((d: any) => (
                      <li key={d.drift_id} className={`${d.severity} ${fresh === d.drift_id ? 'fresh' : ''}`}>
                        <span className="mono so-tl-t">{hm(d.at)}</span>
                        <div>
                          <b>{KIND[d.kind] ?? d.kind}</b><span className="chip">{d.severity}</span>
                          <p>{d.summary}</p>
                          {d.payload_keys?.length > 0 && <p className="mono muted">keys: {d.payload_keys.join(', ')}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <Contract contract={contract} type={selected} source={sources.find((x) => x.source_event_type === selected)} onType={setPick} />
              )}
            </section>
          </div>
        </div>
      </div>
    </Shell>
  )
}

function Contract({ contract, type, source, onType }: { contract: any; type: string; source: any; onType: (t: string) => void }) {
  if (!contract) return <div className="qa-tab-body"><div className="skel" style={{ height: 80 }} /></div>
  const t = contract.types?.[type] ?? { fields: [], extra: [] }
  const hit = Object.keys(source?.reasons ?? {})
  return (
    <div className="qa-tab-body qa-contract">
      <label className="qa-pick">
        <span>Event type</span>
        <select value={type} onChange={(e) => onType(e.target.value)}>
          {Object.keys(contract.types).map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </label>
      <p className="muted small">Envelope (every type): {contract.envelope.map((f: string) => <code key={f}>{f}</code>)} · schema_version 1.x · event_time RFC 3339 with timezone</p>
      {t.fields.length ? (
        <table className="qa-fields">
          <thead><tr><th>Field</th><th>Range</th><th>Required</th></tr></thead>
          <tbody>
            {t.fields.map((f: any) => (
              <tr key={f.field}>
                <td className="mono">{f.field}</td>
                <td className="mono muted">{f.min == null && f.max == null ? 'present, non-empty' : `${f.min ?? '−∞'} … ${f.max ?? '∞'}`}</td>
                <td>{f.required ? <span className="req">required</span> : <span className="muted">optional</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="muted small">No payload field rules beyond the envelope.</p>}
      {t.extra.length > 0 && <ul className="qa-extra">{t.extra.map((x: string) => <li key={x}>{x}</li>)}</ul>}
      {source && <p className="small">{source.rejected_total ? <><b>{source.rejected_total}</b> rejected so far: {hit.map((c) => <code key={c} title={contract.codes[c]}>{c}</code>)}</> : <span className="muted">{fmt(source.inputs)} records checked against this contract, none rejected.</span>}</p>}
    </div>
  )
}

function HealthChart({ history, drifts }: { history: any[]; drifts: any[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(600)
  const [hx, setHx] = useState<number | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    setW(el.clientWidth)
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H = 128, top = 8, plotH = 84, left = 34, right = 10
  const pts = history.filter((h) => h.health != null)
  const n = pts.length
  const lo = Math.min(90, ...pts.map((p) => p.health)) // zoom to 90-100 while healthy, widen when it drops
  const t0 = n ? pts[0].t : 0, t1 = n ? pts[n - 1].t : 1
  const X = (t: number) => left + (n < 2 ? 0 : ((t - t0) / Math.max(1, t1 - t0)) * (w - left - right))
  const Y = (v: number) => top + plotH - ((v - lo) / Math.max(1, 100 - lo)) * plotH
  const line = n > 1 ? monotonePath(pts.map((p) => [X(p.t), Y(p.health)] as [number, number])) : ''
  const area = line && `${line}L${X(t1)},${top + plotH}L${X(t0)},${top + plotH}Z`
  const rej = useMemo(() => pts.map((p, i) => (i ? Math.max(0, p.rejected_total - pts[i - 1].rejected_total) : 0)), [n, t1])
  const maxRej = Math.max(1, ...rej)
  const marks = drifts.map((d) => ({ t: new Date(d.at).getTime() / 1000, d })).filter((m) => n > 1 && m.t >= t0 && m.t <= t1)
  const idx = hx == null || n < 2 ? null : pts.reduce((best, p, i) => (Math.abs(X(p.t) - hx) < Math.abs(X(pts[best].t) - hx) ? i : best), 0)
  const span = n > 1 ? Math.round((t1 - t0) / 60) : 0
  return (
    <div ref={ref} className="qa-chart" onMouseMove={(e) => setHx(e.clientX - e.currentTarget.getBoundingClientRect().left)} onMouseLeave={() => setHx(null)}>
      {n < 2 ? <p className="empty">The first scorecards arrive every 10 s; the line starts after two.</p> : (
        <svg width={w} height={H} role="img" aria-label="Pipeline health over time">
          <defs><linearGradient id="qa-g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4fd18b" stopOpacity=".26" /><stop offset="1" stopColor="#4fd18b" stopOpacity="0" /></linearGradient></defs>
          {[lo, (lo + 100) / 2, 100].map((v, i) => <g key={i}><line x1={left} x2={w - right} y1={Y(v)} y2={Y(v)} stroke="#1c232a" /><text x={left - 6} y={Y(v) + 3.5} textAnchor="end" className="ax">{Math.round(v)}</text></g>)}
          <path d={area} fill="url(#qa-g)" />
          <path d={line} fill="none" stroke="#4fd18b" strokeWidth={1.8} />
          {rej.map((r, i) => r > 0 && <rect key={i} x={X(pts[i].t) - 2} y={H - 6 - (r / maxRej) * 22} width={4} height={(r / maxRej) * 22} rx={1} fill="#f2a93b" />)}
          <line x1={left} x2={w - right} y1={H - 6} y2={H - 6} stroke="#1c232a" />
          {marks.map((m, i) => <g key={i}><line x1={X(m.t)} x2={X(m.t)} y1={top} y2={H - 6} stroke="#f2a93b" strokeDasharray="3 3" /><path d={`M${X(m.t) - 4},${top} L${X(m.t) + 4},${top} L${X(m.t)},${top + 6} Z`} fill="#f2a93b"><title>{m.d.summary}</title></path></g>)}
          <text x={w - right} y={H - 10} textAnchor="end" className="ax">last {span || '<1'} min</text>
          {idx != null && <g><line x1={X(pts[idx].t)} x2={X(pts[idx].t)} y1={top} y2={H - 6} stroke="#4cc9f0" strokeOpacity={0.6} /><circle cx={X(pts[idx].t)} cy={Y(pts[idx].health)} r={3.5} fill="#4fd18b" /></g>}
        </svg>
      )}
      {idx != null && n > 1 && (
        <div className="fl-tip" style={{ left: Math.min(w - 170, X(pts[idx].t) + 10) }}>
          <b>{new Date(pts[idx].t * 1000).toLocaleTimeString('en-IN', { hour12: false })}</b>
          <span>health<em>{pts[idx].health}</em></span>
          <span>reject rate<em>{((pts[idx].reject_rate ?? 0) * 100).toFixed(2)} %</em></span>
          <span>new rejects<em>{rej[idx]}</em></span>
        </div>
      )}
    </div>
  )
}
