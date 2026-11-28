import { CheckCircle2, Clock, DoorOpen, Lock, Ruler, Timer, Truck, Unlock } from 'lucide-react'
import { useState } from 'react'
import { Shell } from '../Shell'
import { ist, post, usePoll } from '../api'
import { useToast } from '../ui'
import './yard.css'

const SPAN_MIN = 120

export default function Yard() {
  const { data: yard } = usePoll<any>('/api/ops/yard', 3000, ['automation', 'command'])
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 3000, ['trip'])
  const { toast, node } = useToast()
  const [mins, setMins] = useState(20)
  const [trip, setTrip] = useState<string>('')
  const [alts, setAlts] = useState<any | null>(null)
  const now = fleet?.sim?.clock_utc ? new Date(fleet.sim.clock_utc).getTime() : Date.now()
  const t0 = now - 15 * 60000
  const pct = (ms: number) => Math.max(0, Math.min(100, ((ms - t0) / (SPAN_MIN * 60000)) * 100))
  const trips: any[] = fleet?.trips ?? []
  const zones = Object.entries<any>(yard ?? {})
  const live = fleet?.zones ?? {}
  const ticks = Array.from({ length: 9 }, (_, i) => t0 + i * 15 * 60000)

  async function hold(zone_id: string, startMs: number) {
    const t = trips.find((x) => x.trip_id === trip)
    try {
      const r = await fetch('/api/ops/yard/holds', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ zone_id, start: new Date(startMs).toISOString(), minutes: mins, trip_id: t?.trip_id, vehicle_id: t?.vehicle_id }) })
      const out = await r.json()
      if (r.status === 201) { toast(`Held ${zone_id} ${ist(new Date(startMs).toISOString())} for ${mins} min${t ? ` · ${t.delivery_id}` : ''}`); setAlts(null) }
      else if (r.status === 409) { setAlts({ zone_id, ...out }); toast('Slot taken — here are the nearest free intervals.') }
      else toast(`Not allowed: ${out.reason?.replace(/_/g, ' ').toLowerCase()}${out.max_length_m ? ` (max ${out.max_length_m} m)` : ''}`)
    } catch { toast('Yard service unavailable') }
  }
  async function act(id: number, a: string) { await post(`/api/ops/yard/holds/${id}/${a}`).then(() => toast(a === 'convert' ? 'Van arrived — hold converted to occupancy' : 'Hold released')).catch(() => toast('Not applied')) }

  return (
    <Shell theme="ops" title="Yard">
      <div className="page">
        <header className="page-h">
          <div><h1>Loading bays</h1><p>Who is in each bay, who is arriving, and a safe way to hold the next slot — holds are atomic, so two dispatchers can never book the same interval.</p></div>
          <div className="yd-ctrl">
            <label>for <select value={trip} onChange={(e) => setTrip(e.target.value)}><option value="">no delivery</option>{trips.map((t) => <option key={t.trip_id} value={t.trip_id}>{t.delivery_id} · {t.vehicle_id}</option>)}</select></label>
            <div className="seg">{[10, 20, 30].map((m) => <button key={m} className={mins === m ? 'on' : ''} onClick={() => setMins(m)}>{m} min</button>)}</div>
          </div>
        </header>

        <div className="grid g-2">
          {zones.map(([zid, z]) => {
            const lz = live[zid] ?? {}
            const busy = (lz.occupied ?? 0) >= z.capacity
            return (
              <div key={zid} className={`card yd-bay ${busy ? 'busy' : ''}`}>
                <div className="yd-bay-h">
                  <span className="yd-door"><DoorOpen size={20} /></span>
                  <div><b>{z.name}</b><small className="mono">{zid}</small></div>
                  <span className={`chip ${busy ? 'warn' : 'live'}`}>{busy ? 'Occupied' : 'Free'}</span>
                </div>
                <div className="yd-facts">
                  <span><Timer size={13} />wait <b>{lz.expected_wait_min ?? 0} min</b></span>
                  <span><Ruler size={13} />max <b>{z.max_vehicle_length_m} m</b></span>
                  <span><Clock size={13} />dwell ≤ <b>{z.max_dwell_min} min</b></span>
                  <span><Lock size={13} />holds <b>{z.holds.filter((h: any) => h.status === 'held').length}</b></span>
                </div>
              </div>
            )
          })}
        </div>

        <div className="card">
          <h3>Timeline · click an empty slot to hold it <span className="muted">now − 15 min → +{SPAN_MIN - 15} min</span></h3>
          <div className="yd-tl">
            <div className="yd-axis">{ticks.map((t) => <span key={t} style={{ left: `${pct(t)}%` }}>{ist(new Date(t).toISOString())}</span>)}</div>
            {zones.map(([zid, z]) => (
              <div className="yd-lane" key={zid}>
                <div className="yd-lbl"><b>{zid}</b><small>{z.name}</small></div>
                <div className="yd-track" onClick={(e) => {
                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                  const ms = t0 + ((e.clientX - r.left) / r.width) * SPAN_MIN * 60000
                  hold(zid, Math.round(ms / 300000) * 300000)
                }} role="button" tabIndex={0} aria-label={`Hold ${zid}`}>
                  <i className="yd-now" style={{ left: `${pct(now)}%` }} />
                  {z.holds.map((h: any) => {
                    const s = new Date(h.start.endsWith('Z') || h.start.includes('+') ? h.start : h.start + 'Z').getTime()
                    return (
                      <span key={h.id} className={`yd-hold s-${h.status}`} style={{ left: `${pct(s)}%`, width: `${pct(s + h.minutes * 60000) - pct(s)}%` }} onClick={(e) => e.stopPropagation()} title={`${h.trip_id ?? 'hold'} · ${h.status}`}>
                        <b>{h.trip_id ?? 'hold'}</b>
                        {h.status === 'held' && <span className="yd-hold-acts"><button onClick={() => act(h.id, 'convert')} aria-label="Arrived"><CheckCircle2 size={13} /></button><button onClick={() => act(h.id, 'release')} aria-label="Release"><Unlock size={13} /></button></span>}
                      </span>
                    )
                  })}
                  {trips.filter((t) => t.zone_id === zid).map((t) => (
                    <span key={t.trip_id} className="yd-arr" style={{ left: `${pct(new Date(t.eta).getTime())}%` }} title={`${t.delivery_id} ETA ${ist(t.eta)}`}><Truck size={13} /><small>{t.delivery_id}</small></span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {alts && (
            <div className="yd-alts">
              <b>{alts.zone_id} is taken{alts.held_by?.length ? ` by ${alts.held_by.join(', ')}` : ''}.</b> Nearest free:
              {(alts.alternatives ?? []).map((a: any, k: number) => <button key={k} className="btn" onClick={() => hold(alts.zone_id, new Date(a.start ?? a.from).getTime())}>{ist(a.start ?? a.from)}</button>)}
            </div>
          )}
        </div>
      </div>
      {node}
    </Shell>
  )
}
