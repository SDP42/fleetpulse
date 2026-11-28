// eWay Sandbox — generic GST e-way bill Part-B desk (fictional; no filing with any government system).
// Signature: a van handoff approved in FleetPulse appears as a pending vehicle update; "File" flows back through Condense.
import { ist } from '../../apps/api'
import { CloneShell, useClone } from '../CloneShell'

export default function EWay() {
  const { board, flash, busy, act } = useClone('eway')
  const items = board?.items ?? []
  return (
    <CloneShell name="eway" nav={['Part-B updates', 'Filed', 'Help']} board={board} flash={flash}
      inbox={(i) => <span><b>{i.subject}</b> · {i.payload.from_vehicle} → {i.payload.to_vehicle}</span>}>
      {(tab) => (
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
              {!items.length && <tr><td colSpan={6} className="cl-empty">No handoffs yet. Approve a reassignment in Dispatch and it lands here.</td></tr>}
            </tbody>
          </table>
        </>
      )}
    </CloneShell>
  )
}
