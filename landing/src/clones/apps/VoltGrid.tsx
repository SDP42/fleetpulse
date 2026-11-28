// VoltGrid — fictional charge-point operator console (modelled on OCPI 2.2.1-style CPO apps).
// Signature: live station grid with port states; FleetPulse reservation requests arrive; Accept / Reject flows back
// through Condense and changes the van's charging option (CPO_SLOT check).
import { usePoll, ist } from '../../apps/api'
import { Blank, CloneShell, mins, useClone, type Item } from '../CloneShell'
import { ChargerTrust } from '../../apps/ChargerTrust'

export default function VoltGrid() {
  const { board, flash, busy, act } = useClone('voltgrid')
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 4000, ['trip'])
  const stations = Object.values<any>(fleet?.stations ?? {})
  const items = board?.items ?? []
  const pending = items.filter((i) => i.status === 'new')
  return (
    <CloneShell name="voltgrid" nav={['Network', 'Reservations', 'Uptime']} board={board} flash={flash}
      facts={[['Stations', stations.length], ['Ports busy', `${stations.reduce((a, s) => a + (s.occupied_ports ?? 0), 0)}/${stations.reduce((a, s) => a + (s.total_ports ?? 0), 0)}`],
        ['Requests waiting', pending.length, pending.length ? 'warn' : undefined], ['Slots confirmed', items.filter((i) => i.status === 'confirmed').length, 'ok'],
        ['Ghost chargers', stations.filter((s) => s.ghost).length, stations.some((s) => s.ghost) ? 'bad' : 'ok']]}
      inbox={(i) => <span><b>{i.payload.vehicle_id}</b> wants {i.payload.station_id} · arrives {i.payload.arrival_soc_pct ?? '—'}%</span>}>
      {(tab) => tab === 'Uptime' ? (
        <div className="cl-card"><h3>Uptime SLA · measured by fleet sessions</h3>
          <ChargerTrust lab={false} />
        </div>
      ) : (
        <>
          <div className="cl-h1"><h1>{tab === 'Network' ? 'Network' : 'Reservation requests'}</h1><p>{pending.length} waiting · {items.filter((i) => i.status === 'confirmed').length} confirmed today</p></div>
          {tab === 'Network' && (
            <div className="cl-grid">
              {stations.map((s) => {
                const occ = s.occupied_ports ?? 0
                const res = items.filter((i) => i.payload.station_id === s.station_id && i.status === 'confirmed').length
                const ports = Array.from({ length: s.total_ports ?? 0 }, (_, k) => (k < occ ? 'busy' : k < occ + res ? 'held' : ''))
                return (
                  <div key={s.station_id} className="cl-card vg-st">
                    <h3>{s.name} <span className={`cl-pill ${s.status === 'online' ? 'ok' : 'bad'}`}>{s.status ?? 'unknown'}</span></h3>
                    <div className="vg-ports" aria-label={`${s.occupied_ports} of ${s.total_ports} ports busy`}>{ports.map((c, k) => <i key={k} className={c} />)}</div>
                    <div className="cl-kv"><span>Queue</span><b>{s.queue_count ?? 0}</b></div>
                    <div className="cl-kv"><span>Effective power</span><b>{s.effective_kw ?? '—'} kW</b></div>
                    <div className="cl-kv"><span>Fleet slots held</span><b>{res}</b></div>
                  </div>
                )
              })}
            </div>
          )}
          <div className="cl-grid">
            {(tab === 'Network' ? pending : items).map((i: Item) => (
              <div key={i.id} className="cl-card cl-new">
                <h3>{i.payload.vehicle_id} → {i.payload.station_id} <span className={`cl-pill ${i.status === 'confirmed' ? 'ok' : i.status === 'rejected' ? 'bad' : 'brand'}`}>{i.status}</span></h3>
                <div className="cl-kv"><span>Arrival charge</span><b>{i.payload.arrival_soc_pct ?? '—'}% (reserve {i.payload.reserve_pct ?? 10}%)</b></div>
                <div className="cl-kv"><span>Delivery</span><b>{i.payload.delivery_id} · due {ist(i.payload.deadline)}</b></div>
                <div className="cl-kv"><span>With a stop here</span><b>ETA {ist(i.payload.option_eta)}</b></div>
                <div className="cl-kv"><span>Lateness now</span><b>{mins(i.payload.lateness_min)}</b></div>
                {i.status === 'new' && <div className="cl-btns">
                  <button className="cl-btn pri" disabled={!!busy} onClick={() => act(i, 'accept')}>Accept · hold a port</button>
                  <button className="cl-btn" disabled={!!busy} onClick={() => act(i, 'reject', { reason: 'no port in window' })}>Reject</button>
                </div>}
              </div>
            ))}
          </div>
          {tab !== 'Network' && !items.length && <Blank name="voltgrid" title="No reservation requests yet">A van that will arrive below reserve asks for a port here.</Blank>}
          <div>
          </div>
        </>
      )}
    </CloneShell>
  )
}
