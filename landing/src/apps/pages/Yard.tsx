import { CheckCircle2, DoorOpen, Truck, Unlock } from 'lucide-react'
import { useState } from 'react'
import { Shell } from '../Shell'
import { ist, post, usePoll } from '../api'
import { useToast } from '../ui'
import './yard.css'

const SPAN_MIN = 120

export default function Yard() {
  const { data: board } = usePoll<any>('/api/ops/yard/board', 3000, ['automation', 'command'])
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 4000, ['trip'])
  const { toast, node } = useToast()
  const [hubId, setHubId] = useState<string | null>(null)
  const [mins, setMins] = useState(20)
  const [trip, setTrip] = useState('')
  const [alts, setAlts] = useState<any | null>(null)
  const hubs: any[] = board?.hubs ?? []
  const hub = hubs.find((h) => h.hub === hubId) ?? hubs[0]
  const now = board?.clock_utc ? new Date(board.clock_utc).getTime() : Date.now()
  const t0 = now - 15 * 60000
  const pct = (ms: number) => Math.max(0, Math.min(100, ((ms - t0) / (SPAN_MIN * 60000)) * 100))
  const ticks = Array.from({ length: 9 }, (_, i) => t0 + i * 15 * 60000)
  const trips: any[] = fleet?.trips ?? []
  const busyBays = hubs.reduce((s, h) => s + h.bays.filter((b: any) => b.occupied + b.held >= 1).length, 0)
  const totalBays = hubs.reduce((s, h) => s + h.bays.length, 0)

  async function hold(zone_id: string, startMs: number) {
    const t = trips.find((x) => x.trip_id === trip)
    const r = await fetch('/api/ops/yard/holds', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ zone_id, start: new Date(startMs).toISOString(), minutes: mins, trip_id: t?.trip_id, vehicle_id: t?.vehicle_id }) })
    const out = await r.json().catch(() => ({}))
    if (r.status === 201) { toast(`Held ${zone_id} at ${ist(new Date(startMs).toISOString())} for ${mins} min`); setAlts(null) }
    else if (r.status === 409) { setAlts({ zone_id, ...out }); toast('Slot taken — nearest free intervals below') }
    else toast(`Not allowed: ${String(out.reason ?? r.status).replace(/_/g, ' ').toLowerCase()}`)
  }
  async function act(id: number, a: string) { await post(`/api/ops/yard/holds/${id}/${a}`).then(() => toast(a === 'convert' ? 'Arrived — hold converted' : 'Hold released')).catch(() => toast('Not applied')) }

  return (
    <Shell theme="ops" title="Yard">
      <div className="yd">
        <aside className="yd-rail" aria-label="Hubs">
          <div className="yd-rail-h"><h1>Loading bays</h1><p><b className="mono">{busyBays}</b>/{totalBays} bays busy across {hubs.length} hubs</p></div>
          <ol className="yd-hubs">
            {hubs.map((h) => {
              const util = Math.round(h.bays.reduce((s: number, b: any) => s + b.utilisation_pct, 0) / Math.max(1, h.bays.length))
              return (
                <li key={h.hub}><button className={hub?.hub === h.hub ? 'on' : ''} onClick={() => { setHubId(h.hub); setAlts(null) }}>
                  <span className="yd-hub-name"><b>{h.name.replace(' hub', '').replace(' (Navi Mumbai)', '')}</b><small>{h.arrivals.length} vans assigned · {util}% utilised today</small></span>
                  <span className="yd-pills">{h.bays.map((b: any) => <i key={b.zone_id} className={b.occupied ? 'busy' : b.held ? 'held' : ''} title={`${b.zone_id} ${b.occupied ? 'occupied' : b.held ? 'held' : 'free'}`} />)}</span>
                </button></li>
              )
            })}
            {!hubs.length && [0, 1, 2, 3, 4].map((i) => <li key={i} className="skel" style={{ height: 52 }} />)}
          </ol>
        </aside>

        {hub && (
          <section className="yd-main">
            <header className="yd-head">
              <div><h2>{hub.name}</h2><p className="muted">Live bay state from the stream · history seeded synthetic</p></div>
              <div className="yd-ctrl">
                <label>Hold for <select value={trip} onChange={(e) => setTrip(e.target.value)}><option value="">no delivery</option>{trips.map((t) => <option key={t.trip_id} value={t.trip_id}>{t.delivery_id} · {t.vehicle_id}</option>)}</select></label>
                <div className="seg">{[10, 20, 30].map((m) => <button key={m} className={mins === m ? 'on' : ''} onClick={() => setMins(m)}>{m} min</button>)}</div>
              </div>
            </header>

            <div className="yd-bays">
              {hub.bays.map((b: any) => {
                const state = b.occupied ? 'busy' : b.held ? 'held' : 'free'
                return (
                  <article key={b.zone_id} className={`yd-bay s-${state}`}>
                    <div className="yd-bay-h"><DoorOpen size={18} /><b>{b.name.split(' bay ')[1] ? `Bay ${b.name.split(' bay ')[1]}` : b.name}</b><span className="mono muted">{b.zone_id}</span>
                      <span className={`chip ${state === 'busy' ? 'warn' : state === 'held' ? '' : 'live'}`}>{state === 'busy' ? `Occupied · ${b.wait_min} min wait` : state === 'held' ? 'Held' : 'Free'}</span></div>
                    <dl>
                      <div><dt>Served today</dt><dd className="mono">{b.served_today}</dd></div>
                      <div><dt>Avg dwell</dt><dd className="mono">{b.avg_dwell_min} min</dd></div>
                      <div><dt>Utilisation</dt><dd className="mono">{b.utilisation_pct}%</dd></div>
                      <div><dt>Fits up to</dt><dd className="mono">{b.max_vehicle_length_m} m</dd></div>
                    </dl>
                  </article>
                )
              })}
            </div>

            <div className="yd-two">
              <div className="card">
                <h3>Bay utilisation by hour</h3>
                <div className="yd-bars" role="img" aria-label="Hourly utilisation">
                  {hub.hourly_utilisation.map((u: number, i: number) => (
                    <div key={i} className="yd-bar"><i style={{ height: `${u}%` }} className={u > 85 ? 'hot' : ''} /><small className="mono">{String(hub.hours[i]).padStart(2, '0')}</small></div>
                  ))}
                </div>
              </div>
              <div className="card">
                <h3>Vans assigned to this hub <span className="chip">{hub.arrivals.length}</span></h3>
                <ol className="yd-arrivals">
                  {hub.arrivals.map((a: any) => (
                    <li key={a.trip_id}><Truck size={15} /><span><b className="mono">{a.vehicle_id}</b> · {a.delivery_id}<small>{a.zone_id}</small></span>
                      <span className={`mono tone-${a.late_min > 0 ? 'high' : 'routine'}`}>{a.eta ? ist(a.eta) : '—'}{a.late_min > 0 ? ` +${Math.round(a.late_min)}` : ''}</span></li>
                  ))}
                  {!hub.arrivals.length && <li className="muted">No vans assigned right now.</li>}
                </ol>
              </div>
            </div>

            <div className="card">
              <h3>Timeline · click an empty slot to hold it <span className="muted">now −15 → +{SPAN_MIN - 15} min</span></h3>
              <div className="yd-tl">
                <div className="yd-axis">{ticks.map((t) => <span key={t} style={{ left: `${pct(t)}%` }}>{ist(new Date(t).toISOString())}</span>)}</div>
                {hub.bays.map((b: any) => (
                  <div className="yd-lane" key={b.zone_id}>
                    <div className="yd-lbl"><b className="mono">{b.zone_id}</b></div>
                    <div className="yd-track" role="button" tabIndex={0} aria-label={`Hold ${b.zone_id}`} onClick={(e) => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                      hold(b.zone_id, Math.round((t0 + ((e.clientX - r.left) / r.width) * SPAN_MIN * 60000) / 300000) * 300000)
                    }}>
                      <i className="yd-now" style={{ left: `${pct(now)}%` }} />
                      {b.holds.map((h: any) => {
                        const s = new Date(h.start.endsWith('Z') || h.start.includes('+') ? h.start : h.start + 'Z').getTime()
                        return (
                          <span key={h.id} className="yd-hold" style={{ left: `${pct(s)}%`, width: `${pct(s + h.minutes * 60000) - pct(s)}%` }} onClick={(e) => e.stopPropagation()}>
                            <b>{h.trip_id ?? 'hold'}</b>
                            <span className="yd-hold-acts"><button onClick={() => act(h.id, 'convert')} aria-label="Arrived"><CheckCircle2 size={13} /></button><button onClick={() => act(h.id, 'release')} aria-label="Release"><Unlock size={13} /></button></span>
                          </span>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
              {alts && <div className="yd-alts"><b>{alts.zone_id} is taken.</b> Nearest free:{(alts.alternatives ?? []).map((a: any, k: number) => <button key={k} className="btn" onClick={() => hold(alts.zone_id, new Date(a.start).getTime())}>{ist(a.start)}</button>)}</div>}
            </div>
          </section>
        )}
      </div>
      {node}
    </Shell>
  )
}
