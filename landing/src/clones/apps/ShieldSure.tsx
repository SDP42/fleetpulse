// ShieldSure — fictional motor-insurer claims desk (modelled on FNOL intake). Signature: a first-notice-of-loss card
// built automatically from the transform's evidence (risk, reason codes, cited event ids). "Open claim" flows back
// through Condense and is recorded in the trip's lineage and the audit ledger.
import { ist, usePoll } from '../../apps/api'
import { EvidenceChip } from '../../apps/kit'
import { Blank, CloneShell, useClone } from '../CloneShell'

export default function ShieldSure() {
  const { board, flash, busy, act } = useClone('shieldsure')
  const items = board?.items ?? []
  const { data: safety } = usePoll<any>('/api/safety/overview', 10000)
  return (
    <CloneShell name="shieldsure" nav={['FNOL queue', 'Open claims', 'Fleet policy']} board={board} flash={flash}
      facts={[['FNOL drafts', items.filter((i) => i.status === 'new').length, items.some((i) => i.status === 'new') ? 'warn' : undefined], ['Claims open', items.filter((i) => i.status === 'claim open').length],
        ['Vans with events', safety?.vehicles_with_events ?? '—'], ['Context credit', safety ? `+${(safety.drivers ?? []).reduce((a: number, d: any) => a + (d.context_credit ?? 0), 0)} pts` : '—', 'ok']]}
      inbox={(i) => <span><b>{i.payload.vehicle_id}</b> · {i.payload.reason_codes?.slice(0, 2).join(', ')}</span>}>
      {(tab) => {
        const list = tab === 'Open claims' ? items.filter((i) => i.status === 'claim open') : tab === 'FNOL queue' ? items.filter((i) => i.status === 'new') : []
        if (tab === 'Fleet policy') return (
          <>
            <div className="cl-h1"><h1>Usage-based policy</h1><p>Illustrative premium factors from context-fair driving scores. Sandbox: not a real premium.</p></div>
            <table className="cl-table"><thead><tr><th>Vehicle</th><th>Events</th><th>Raw score</th><th>Fair score</th><th>Premium factor</th><th>Coaching</th></tr></thead><tbody>
              {(safety?.drivers ?? []).map((d: any) => {
                const f = (1 + (85 - d.fair_score) / 200).toFixed(2)
                return <tr key={d.vehicle_id}><td><b>{d.vehicle_id}</b></td><td>{d.events}</td><td>{d.raw_score}</td><td><span className={`cl-pill ${d.fair_score >= 85 ? 'ok' : d.fair_score >= 70 ? 'warn' : 'bad'}`}>{d.fair_score}</span></td><td>× {f}</td><td><small>{d.coaching_note}</small></td></tr>
              })}
              {!safety?.drivers?.length && <tr><td colSpan={6}><Blank name="shieldsure" title="No driving events yet" /></td></tr>}
            </tbody></table>
          </>
        )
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
            </div>
            {!list.length && <Blank name="shieldsure" title={tab === 'FNOL queue' ? 'No incidents routed here yet' : 'No open claims'}>Critical risk or repeated harsh events route a first-notice-of-loss draft here, sealed with its evidence.</Blank>}
            <div>
            </div>
          </>
        )
      }}
    </CloneShell>
  )
}
