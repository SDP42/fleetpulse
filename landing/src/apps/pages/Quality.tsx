// /quality: the dead-letter stream as an instrument. fleetpulse-quality (a Condense transform) reads rejected.v1 and
// the main transform's metrics; this console shows its per-source scorecard and the schema-drift alerts it raises.
import { AlertTriangle, FlaskConical, GitBranch, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Shell } from '../Shell'
import { onLive, post, usePoll } from '../api'
import { CondenseTag, pushToast, Readout, StateRibbon } from '../kit'
import { Ring } from '../ui'
import './streamops.css'

const KIND: Record<string, string> = { first_failure: 'First failure', new_error_code: 'New error code', new_payload_shape: 'New payload shape' }
const hm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour12: false, timeZone: 'Asia/Kolkata' }) : '--')

export default function Quality() {
  const { data } = usePoll<any>('/api/stream-quality', 3000, ['drift', 'quality'])
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState<string | null>(null)
  useEffect(() => onLive((m) => {
    if (m.type === 'drift') { setFresh(m.data.drift_id); pushToast(`Schema drift: ${m.data.summary}`, 'var(--warn)') }
  }), [])
  const s = data?.scorecard
  const tf = data?.transform
  const inject = async () => {
    setBusy(true)
    try { await post('/api/stream-quality/inject'); pushToast('Malformed batch sent into the raw topics', 'var(--sel)') } finally { setTimeout(() => setBusy(false), 1500) }
  }
  const health = s?.overall_health
  return (
    <Shell theme="ops" title="Data quality">
      <div className="page so">
        <header className="so-head">
          <div>
            <h1>Data quality</h1>
            <p className="muted">Stage B dead-letters anything malformed. The <b>fleetpulse-quality</b> transform watches that stream, scores every source, and raises an alert the moment a source starts failing in a way it never did before.</p>
            <div className="so-tags">
              <StateRibbon state={tf?.state === 'live' ? 'live' : 'unknown'}>{tf?.runtime ?? 'waiting'}</StateRibbon>
              <CondenseTag runtime={tf?.runtime} />
              <span className="mono muted">rejected.v1 + state.v1 → state.v1 + alerts.v1</span>
            </div>
          </div>
          <button className="btn" onClick={inject} disabled={busy}><FlaskConical size={15} />Inject malformed batch</button>
        </header>

        <section className="so-hero">
          <div className="so-gauge card">
            <Ring value={health ?? 0} size={150} stroke={14} color={health == null ? 'var(--faint)' : health >= 95 ? 'var(--live)' : health >= 80 ? 'var(--warn)' : 'var(--crit)'} label={health == null ? '--' : String(health)} />
            <div><small>Pipeline health</small><p className="muted">100 minus ten points per 1 % of inputs rejected.</p></div>
          </div>
          <dl className="so-read card">
            <div><dt>Inputs seen by stage A</dt><dd><Readout value={s?.inputs_total} /></dd></div>
            <div><dt>Dead-lettered</dt><dd><Readout value={s?.rejected_total} /></dd></div>
            <div><dt>Reject rate</dt><dd>{s?.reject_rate != null ? `${(s.reject_rate * 100).toFixed(2)} %` : '--'}</dd></div>
            <div><dt>Drift alerts</dt><dd className={data?.drifts?.length ? 'warn' : ''}><Readout value={data?.drifts?.length ?? null} /></dd></div>
          </dl>
        </section>

        <div className="so-grid">
          <section className="card">
            <h3><ShieldCheck size={14} />Sources</h3>
            {!s?.sources?.length && <p className="empty">No rejects yet. Every source is clean. Inject a malformed batch to watch the path work.</p>}
            <ul className="so-src">
              {s?.sources?.map((x: any) => (
                <li key={x.source_event_type} className={x.drifting ? 'drift' : ''}>
                  <div className="so-src-h">
                    <b className="mono">{x.source_event_type}</b>
                    {x.drifting && <span className="chip warn"><AlertTriangle size={11} />drift</span>}
                    <em className="mono">{x.health}</em>
                  </div>
                  <div className="bar"><i className={x.health >= 90 ? '' : x.health >= 60 ? 'warn' : 'crit'} style={{ width: `${x.health}%` }} /></div>
                  <div className="so-reasons">
                    {Object.entries(x.reasons).map(([k, v]) => <span key={k} className="chip"><span className="mono">{k}</span><b>{v as number}</b></span>)}
                    <span className="muted mono">{x.rejected_window} in 5 min</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <section className="card">
            <h3><GitBranch size={14} />Schema-drift alerts</h3>
            {!data?.drifts?.length && <p className="empty">No drift detected.</p>}
            <ol className="so-tl">
              {data?.drifts?.map((d: any) => (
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
          </section>
        </div>
      </div>
    </Shell>
  )
}
