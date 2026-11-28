// eWay Sandbox — generic GST e-way bill Part-B desk (fictional; no filing with any government system).
// Signature: a van handoff approved in FleetPulse appears as a pending vehicle update; "File" flows back through Condense.
import { ist } from '../../apps/api'
import { Blank, CloneShell, useClone } from '../CloneShell'

export default function EWay() {
  const { board, flash, busy, act } = useClone('eway')
  const items = board?.items ?? []
  return (
    <CloneShell name="eway" nav={['Part-B updates', 'Filed', 'Help']} board={board} flash={flash}
      facts={[['Pending updates', items.filter((i) => i.status === 'new').length, items.some((i) => i.status === 'new') ? 'warn' : 'ok'], ['Filed', items.filter((i) => i.status === 'filed').length, 'ok'], ['Handoffs this run', items.length]]}
      inbox={(i) => <span><b>{i.subject}</b> · {i.payload.from_vehicle} → {i.payload.to_vehicle}</span>}>
      {(tab) => tab === 'Help' ? (
        <div className="cl-card"><h3>How a handoff becomes a Part-B update</h3><ol className="ew-steps"><li>A dispatcher approves <b>Reassign to EV-02</b> in FleetPulse.</li><li>The Condense transform routes a <code>partner.request</code> to this desk (stage F).</li><li>You file the new vehicle number here; the reply goes back through Condense as <code>partner.filed</code>.</li><li>The trip’s lineage and the audit ledger record it. Nothing is filed with any government system — this is a sandbox.</li></ol></div>
      ) : (
        <>
          <div className="cl-h1"><h1>{tab}</h1><p>Every handoff legally needs the vehicle number updated. Sandbox only: nothing is filed anywhere.</p></div>
          <table className="cl-table">
            <thead><tr><th>Consignment</th><th>From vehicle</th><th>To vehicle</th><th>Raised</th><th>Status</th><th /></tr></thead>
            <tbody>
              {items.filter((i) => tab !== 'Filed' || i.status === 'filed').map((i) => (
                <tr key={i.id} className="cl-new"><td><b>{i.subject}</b></td><td>{i.payload.from_vehicle}</td><td>{i.payload.to_vehicle}</td><td>{ist(i.payload.event_time)}</td>
                  <td><span className={`cl-pill ${i.status === 'filed' ? 'ok' : 'warn'}`}>{i.status === 'new' ? 'pending' : i.status}</span></td>
                  <td>{i.status === 'new' && <button className="cl-btn pri" disabled={!!busy} onClick={() => act(i, 'file', { vehicle_no: i.payload.to_vehicle })}>File Part-B</button>}</td></tr>
              ))}
              {!items.length && <tr><td colSpan={6}><Blank name="eway" title="No handoffs yet">Approve a reassignment in Dispatch and the vehicle update lands here.</Blank></td></tr>}
            </tbody>
          </table>
        </>
      )}
    </CloneShell>
  )
}
