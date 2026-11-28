// Free EV finder: idle electric vans ranked for a job, with one-tap assignment that reaches the driver app via Kafka.
import { Check, Send, Zap } from 'lucide-react'
import { useState } from 'react'
import { post, usePoll } from './api'

export function FreeEvs({ lat, lon, place, tripKm = 8, window: win, onToast, limit = 6 }: { lat: number; lon: number; place: string; tripKm?: number; window?: string; onToast: (s: string) => void; limit?: number }) {
  const { data } = usePoll<any>(`/api/ops/free-evs?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&trip_km=${tripKm}`, 5000)
  const [done, setDone] = useState<string | null>(null)
  async function assign(vid: string) {
    try { await post('/api/ops/assign', { vehicle_id: vid, lat, lon, place, window: win }); setDone(vid); onToast(`${vid} assigned to ${place}. The driver app shows the new job now.`) }
    catch { onToast('Assignment failed — try again') }
  }
  const list: any[] = data?.vehicles ?? []
  const free = list.filter((v) => v.available)
  return (
    <div className="fe">
      <div className="fe-h"><Zap size={14} /><b>{free.length}</b> free EVs can take this · {list.length - free.length} can’t</div>
      <ol className="fe-list">
        {list.slice(0, limit).map((v) => (
          <li key={v.vehicle_id} className={v.available ? '' : 'no'}>
            <span className="mono fe-id">{v.vehicle_id}</span>
            <span className="fe-mid">
              <span>{v.pickup_km} km away · ~{v.pickup_min} min</span>
              <small>{v.available ? `${v.soc_pct?.toFixed(0)}% now → ${v.soc_after_pct}% after the job` : v.why_not.join(' · ')}</small>
            </span>
            {v.available
              ? <button className={`btn ${done === v.vehicle_id ? '' : 'primary'}`} onClick={() => assign(v.vehicle_id)} disabled={done === v.vehicle_id}>{done === v.vehicle_id ? <><Check size={14} />Sent</> : <><Send size={14} />Assign</>}</button>
              : <span className="chip">unavailable</span>}
          </li>
        ))}
        {!data && <li className="skel" style={{ height: 120 }} />}
      </ol>
    </div>
  )
}
