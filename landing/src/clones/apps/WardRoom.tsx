// Ward War-Room — fictional municipal ward control room. Signature: crowd-sensed flood cells (anonymised: no
// vehicle ids) from the transform's hazard detector; "Close road" flows back through Condense, closes the segment
// and every affected delivery re-plans around it (ROAD_CLOSED).
import { MapView, type Point } from '../../apps/MapView'
import '../../apps/theme.css'
import { ist } from '../../apps/api'
import { Blank, CloneShell, useClone } from '../CloneShell'

export default function WardRoom() {
  const { board, flash, busy, act } = useClone('wardroom')
  const items = board?.items ?? []
  const pts: Point[] = items.filter((i) => i.payload.lat).map((i) => ({ id: i.subject, lat: i.payload.lat, lon: i.payload.lon, kind: 'flood', label: `${i.payload.name} · ${Math.round((i.payload.confidence ?? 0) * 100)}%` }))
  return (
    <CloneShell name="wardroom" nav={['Live cells', 'Closures', 'Ward log']} board={board} flash={flash}
      facts={[['Open cells', items.filter((i) => i.payload.status !== 'cleared').length, items.some((i) => i.payload.status !== 'cleared') ? 'bad' : 'ok'], ['Roads closed', items.filter((i) => i.status === 'road closed').length], ['Cleared', items.filter((i) => i.payload.status === 'cleared').length, 'ok']]}
      inbox={(i) => <span><b>{i.payload.name ?? i.subject}</b> · {i.payload.status} · {i.payload.distinct_vehicles} probes</span>}>
      {(tab) => (
        <>
          <div className="cl-h1"><h1>{tab === 'Live cells' ? 'Flood & road cells' : tab}</h1><p>Sensed by delivery vans slowing in rain. Anonymised: the ward sees cells, never vehicles.</p></div>
          {tab === 'Live cells' && <div className="wr-map"><MapView theme="street" points={pts} zoom={11} center={[72.88, 19.07]} /></div>}
          <div className="cl-grid">
            {items.filter((i) => tab !== 'Closures' || i.status === 'road closed').map((i) => (
              <div key={i.id} className="cl-card cl-new">
                <h3>{i.payload.name ?? i.subject} <span className={`cl-pill ${i.payload.status === 'cleared' ? 'ok' : 'bad'}`}>{i.payload.status}</span></h3>
                <div className="cl-kv"><span>Confidence</span><b>{Math.round((i.payload.confidence ?? 0) * 100)}%</b></div>
                <div className="cl-kv"><span>Independent probes</span><b>{i.payload.distinct_vehicles ?? '—'}</b></div>
                <div className="cl-kv"><span>Rain</span><b>{i.payload.rain_mm_h ?? '—'} mm/h</b></div>
                <div className="cl-kv"><span>Since</span><b>{ist(i.payload.event_time)}</b></div>
                {i.status === 'new' && <div className="cl-btns">
                  <button className="cl-btn" disabled={!!busy} onClick={() => act(i, 'ack')}>Acknowledge</button>
                  <button className="cl-btn pri" disabled={!!busy} onClick={() => act(i, 'close_road', { segment_id: 'SEG-12', reason: 'waterlogging' })}>Close road SEG-12</button>
                </div>}
              </div>
            ))}
          </div>
          {!items.length && <Blank name="wardroom" title="No flood cells yet">A cell opens when 3+ vans crawl through the same low point in rain.</Blank>}
          <div>
          </div>
        </>
      )}
    </CloneShell>
  )
}
