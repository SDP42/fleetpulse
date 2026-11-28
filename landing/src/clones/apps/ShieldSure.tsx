// ShieldSure — fictional motor-insurer claims desk (modelled on FNOL intake). Signature: a first-notice-of-loss card
// built automatically from the transform's evidence (risk, reason codes, cited event ids). "Open claim" flows back
// through Condense and is recorded in the trip's lineage and the audit ledger.
import { ist } from '../../apps/api'
import { EvidenceChip } from '../../apps/kit'
import { CloneShell, useClone } from '../CloneShell'

export default function ShieldSure() {
  const { board, flash, busy, act } = useClone('shieldsure')
  const items = board?.items ?? []
  return (
    <CloneShell name="shieldsure" nav={['FNOL queue', 'Open claims', 'Fleet policy']} board={board} flash={flash}
      inbox={(i) => <span><b>{i.payload.vehicle_id}</b> · {i.payload.reason_codes?.slice(0, 2).join(', ')}</span>}>
      {(tab) => {
        const list = tab === 'Open claims' ? items.filter((i) => i.status === 'claim open') : tab === 'FNOL queue' ? items.filter((i) => i.status === 'new') : []
        if (tab === 'Fleet policy') return <div className="cl-card"><h3>Fleet policy (sandbox)</h3><p className="cl-empty">Context-fair usage-based pricing uses the fleet's driver fair-scores; nothing here is a real premium.</p></div>
        return (
          <>
            <div className="cl-h1"><h1>{tab}</h1><p>Drafted from sealed fleet telemetry. A human adjuster still decides.</p></div>
            <div className="cl-grid">
              {list.map((i) => {
                const ev: string[] = i.payload.evidence_event_ids ?? []
                const completeness = Math.min(100, Math.round((ev.length / 6) * 100))
                return (
                  <article key={i.id} className="cl-card cl-new ss-card">
                    <h3>FNOL draft · {i.payload.vehicle_id}</h3>
                    <div className="cl-kv"><span>Delivery</span><b>{i.payload.delivery_id}</b></div>
                    <div className="cl-kv"><span>When</span><b>{ist(i.payload.event_time)}</b></div>
                    <div className="cl-kv"><span>Trigger</span><b>{(i.payload.reason_codes ?? []).join(', ') || 'critical risk'}</b></div>
                    <div className="cl-kv"><span>Safety component</span><b>{i.payload.safety_component != null ? i.payload.safety_component.toFixed(2) : '—'}</b></div>
                    <div className="ss-meter" title="Share of the evidence window that is present (not a fraud verdict)"><span>Evidence completeness</span><div><i style={{ width: `${completeness}%` }} /></div><b>{completeness}%</b></div>
                    <div className="ss-ev">{ev.slice(-6).map((id) => <EvidenceChip key={id} id={id} />)}</div>
                    {i.status === 'new' && <div className="cl-btns"><button className="cl-btn pri" disabled={!!busy} onClick={() => act(i, 'open_claim')}>Open claim</button></div>}
                  </article>
                )
              })}
              {!list.length && <p className="cl-empty">{tab === 'FNOL queue' ? 'No incidents routed here in this run. Critical risk or repeated harsh events route a draft here.' : 'No open claims.'}</p>}
            </div>
          </>
        )
      }}
    </CloneShell>
  )
}
