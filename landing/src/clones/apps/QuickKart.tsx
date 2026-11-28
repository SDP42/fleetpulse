// QuickKart Merchant — fictional shipper SLA console (modelled on marketplace seller dashboards).
// Signature: per-order SLA clock; when the transform attributes the delay to the road or the consignee site,
// the console suggests waiving the carrier penalty, and the decision flows back through Condense.
import { ist } from '../../apps/api'
import { CloneShell, mins, useClone } from '../CloneShell'

const ATTR: Record<string, [string, string]> = { road: ['Road (traffic / flooding)', 'warn'], 'consignee site': ['Consignee site (bay wait)', 'warn'], carrier: ['Carrier', 'bad'] }
const PENALTY_PER_MIN = 12 // ₹, illustrative

export default function QuickKart() {
  const { board, flash, busy, act } = useClone('quickkart')
  const items = board?.items ?? []
  const late = items.filter((i) => (i.payload.lateness_min ?? 0) > 0)
  const atRisk = late.reduce((a, i) => a + Math.round(i.payload.lateness_min) * PENALTY_PER_MIN, 0)
  return (
    <CloneShell name="quickkart" nav={['Orders', 'Penalties', 'Payouts']} board={board} flash={flash}
      inbox={(i) => <span><b>{i.subject}</b> · {mins(i.payload.lateness_min)} · cause: {i.payload.attribution}</span>}>
      {(tab) => (
        <>
          <div className="cl-h1"><h1>{tab === 'Orders' ? 'Orders on the road' : tab}</h1><p>{late.length} late · ₹{atRisk.toLocaleString('en-IN')} penalty exposure (illustrative ₹{PENALTY_PER_MIN}/min)</p></div>
          <table className="cl-table">
            <thead><tr><th>Order</th><th>Promised</th><th>Expected</th><th>SLA clock</th><th>Delay caused by</th><th>Penalty</th><th /></tr></thead>
            <tbody>
              {items.map((i) => {
                const l = i.payload.lateness_min ?? 0
                const [label, tone] = ATTR[i.payload.attribution] ?? [i.payload.attribution, '']
                const waivable = i.payload.attribution !== 'carrier'
                return (
                  <tr key={i.id} className="cl-new">
                    <td><b>{i.subject}</b><br /><small className="muted">{i.payload.vehicle_id}</small></td>
                    <td>{ist(i.payload.deadline)}</td>
                    <td>{ist(i.payload.eta)}</td>
                    <td><span className={`cl-pill ${l > 15 ? 'bad' : l > 0 ? 'warn' : 'ok'}`}>{l > 0 ? `${Math.round(l)} min late` : 'on time'}</span></td>
                    <td><span className={`cl-pill ${tone}`}>{label}</span></td>
                    <td>{i.status === 'penalty waived' ? <s>₹{Math.round(l) * PENALTY_PER_MIN}</s> : `₹${Math.max(0, Math.round(l)) * PENALTY_PER_MIN}`}</td>
                    <td>{i.status === 'new' && l > 0 ? (
                      <div className="cl-btns" style={{ marginTop: 0 }}>
                        {waivable && <button className="cl-btn pri" disabled={!!busy} onClick={() => act(i, 'waive')} title="The evidence pack attributes this delay outside the carrier's control">Waive</button>}
                        <button className="cl-btn" disabled={!!busy} onClick={() => act(i, 'dispute')}>Dispute</button>
                      </div>
                    ) : <span className="cl-pill brand">{i.status === 'new' ? 'watching' : i.status}</span>}</td>
                  </tr>
                )
              })}
              {!items.length && <tr><td colSpan={7} className="cl-empty">No SLA updates in this run yet.</td></tr>}
            </tbody>
          </table>
        </>
      )}
    </CloneShell>
  )
}
