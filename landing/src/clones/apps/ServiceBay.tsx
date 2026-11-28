// ServiceBay — fictional OEM dealer workshop board (modelled on dealer service-scheduling systems).
// Signature: predicted-failure job cards auto-arrive with fault flags and the health evidence; "Book slot" or
// "Send mobile van" flows back through Condense and removes the van from the backup pool (AVAILABLE check).
import { usePoll } from '../../apps/api'
import { Blank, CloneShell, useClone, type Item } from '../CloneShell'

const PARTS: Record<string, string> = { TEMP_SUSTAINED: 'Coolant pump + thermostat', VIBRATION: 'Engine mount set', F101: 'Radiator fan relay', P0217: 'Coolant temp sensor', HEALTH: 'Diagnostic scan', BATTERY_TEMP: 'Pack thermal service' }

const COLS: [string, string[]][] = [['Incoming', ['new']], ['Booked in workshop', ['booked']], ['Mobile van on the way', ['mobile van sent']]]

export default function ServiceBay() {
  const { board, flash, busy, act } = useClone('servicebay')
  const items = board?.items ?? []
  const { data: prog } = usePoll<any[]>('/api/ops/maintenance', 8000)
  const pull = (prog ?? []).filter((p) => p.recommended_action === 'pull from service now')
  const card = (i: Item) => (
    <div key={i.id} className="cl-card cl-new sb-card">
      <h3>{i.subject} <small className="cl-pill brand">health {Math.round((i.payload.health_component ?? 0) * 100)}%</small></h3>
      <div className="sb-flags">{(i.payload.fault_flags?.length ? i.payload.fault_flags : i.payload.reason_codes ?? []).map((f: string) => <span key={f} className="cl-pill warn">{f}</span>)}</div>
      <div className="cl-kv"><span>On delivery</span><b>{i.payload.delivery_id ?? '—'}</b></div>
      <div className="cl-kv"><span>Signals</span><b>{(i.payload.history?.length ?? 0) + 1} updates</b></div>
      {i.status === 'new' && <div className="cl-btns">
        <button className="cl-btn pri" disabled={!!busy} onClick={() => act(i, 'book')}>Book tonight's slot</button>
        <button className="cl-btn" disabled={!!busy} onClick={() => act(i, 'mobile_van')}>Send mobile van</button>
      </div>}
    </div>
  )
  return (
    <CloneShell name="servicebay" nav={['Workshop', 'Parts', 'Warranty']} board={board} flash={flash}
      facts={[['Incoming jobs', items.filter((i) => i.status === 'new').length, items.some((i) => i.status === 'new') ? 'warn' : undefined], ['Booked tonight', items.filter((i) => i.status === 'booked').length, 'ok'],
        ['Mobile vans out', items.filter((i) => i.status === 'mobile van sent').length], ['Fleet vans to pull now', pull.length, pull.length ? 'bad' : 'ok']]}
      inbox={(i) => <span><b>{i.subject}</b> · {(i.payload.fault_flags ?? i.payload.reason_codes ?? []).join(', ') || 'health trend'}</span>}>
      {(tab) => tab === 'Parts' ? (
        <>
          <div className="cl-h1"><h1>Parts to reserve</h1><p>Derived from each job card’s fault flags, so parts are on the shelf when the van arrives.</p></div>
          <table className="cl-table"><thead><tr><th>Vehicle</th><th>Signal</th><th>Part</th><th>Job status</th></tr></thead><tbody>
            {items.flatMap((i) => (i.payload.fault_flags?.length ? i.payload.fault_flags : i.payload.reason_codes ?? ['HEALTH']).map((f: string) => <tr key={i.id + f}><td><b>{i.subject}</b></td><td><span className="cl-pill warn">{f}</span></td><td>{PARTS[f] ?? 'Diagnostic scan'}</td><td><span className="cl-pill brand">{i.status}</span></td></tr>))}
            {!items.length && <tr><td colSpan={4}><Blank name="servicebay" title="No jobs yet" /></td></tr>}
          </tbody></table>
        </>
      ) : tab === 'Warranty' ? (
        <>
          <div className="cl-h1"><h1>Warranty watch</h1><p>Trend-to-failure from fleet telemetry: what a pre-assessment would cover (sandbox, not a certified diagnosis).</p></div>
          <table className="cl-table"><thead><tr><th>Vehicle</th><th>Signal</th><th>Now</th><th>Trend</th><th>To critical</th><th>Recommendation</th></tr></thead><tbody>
            {(prog ?? []).filter((p) => p.temperature?.current != null).sort((a, b) => (a.temperature.minutes_to_critical ?? 1e9) - (b.temperature.minutes_to_critical ?? 1e9)).slice(0, 12).map((p) => (
              <tr key={p.vehicle_id}><td><b>{p.vehicle_id}</b></td><td>{p.temperature.signal.replace(/_/g, ' ')}</td><td>{p.temperature.current.toFixed(0)}°</td><td>{p.temperature.slope_per_min > 0 ? '+' : ''}{p.temperature.slope_per_min.toFixed(1)}/min</td>
                <td><span className={`cl-pill ${(p.temperature.minutes_to_critical ?? 99) < 5 ? 'bad' : (p.temperature.minutes_to_critical ?? 99) < 30 ? 'warn' : 'ok'}`}>{p.temperature.minutes_to_critical == null ? 'stable' : `${Math.round(p.temperature.minutes_to_critical)} min`}</span></td><td>{p.recommended_action}</td></tr>
            ))}
          </tbody></table>
        </>
      ) : (
        <>
          <div className="cl-h1"><h1>Workshop board</h1><p>Jobs arrive before the breakdown, with the vehicle's own evidence.</p></div>
          <div className="sb-cols">
            {COLS.map(([t, st]) => (
              <section key={t} className="sb-col"><h2>{t} <span className="cl-pill">{items.filter((i) => st.includes(i.status)).length}</span></h2>
                {items.filter((i) => st.includes(i.status)).map(card)}
                {t === 'Incoming' && !items.some((i) => st.includes(i.status)) && <Blank name="servicebay" title="No incoming jobs">Predicted failures arrive here before the breakdown.</Blank>}
              </section>
            ))}
          </div>
        </>
      )}
    </CloneShell>
  )
}
