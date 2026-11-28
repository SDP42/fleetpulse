// ServiceBay — fictional OEM dealer workshop board (modelled on dealer service-scheduling systems).
// Signature: predicted-failure job cards auto-arrive with fault flags and the health evidence; "Book slot" or
// "Send mobile van" flows back through Condense and removes the van from the backup pool (AVAILABLE check).
import { CloneShell, useClone, type Item } from '../CloneShell'

const COLS: [string, string[]][] = [['Incoming', ['new']], ['Booked in workshop', ['booked']], ['Mobile van on the way', ['mobile van sent']]]

export default function ServiceBay() {
  const { board, flash, busy, act } = useClone('servicebay')
  const items = board?.items ?? []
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
      inbox={(i) => <span><b>{i.subject}</b> · {(i.payload.fault_flags ?? i.payload.reason_codes ?? []).join(', ') || 'health trend'}</span>}>
      {(tab) => tab !== 'Workshop' ? <div className="cl-card"><h3>{tab}</h3><p className="cl-empty">Part reservations and warranty pre-assessments are generated from the same job cards (sandbox).</p></div> : (
        <>
          <div className="cl-h1"><h1>Workshop board</h1><p>Jobs arrive before the breakdown, with the vehicle's own evidence.</p></div>
          <div className="sb-cols">
            {COLS.map(([t, st]) => (
              <section key={t} className="sb-col"><h2>{t} <span className="cl-pill">{items.filter((i) => st.includes(i.status)).length}</span></h2>
                {items.filter((i) => st.includes(i.status)).map(card)}
              </section>
            ))}
          </div>
        </>
      )}
    </CloneShell>
  )
}
