// /yard: one-screen loading-bay operations board. Left: hubs ranked by pressure. Right: the selected hub as a top-down
// dock plan (occupied bays show the parked van, held bays are hatched, inbound vans queue at the gate), bay instruments,
// a Gantt of holds + inbound ETAs where clicking an empty slot holds it, and an hourly utilisation heat strip.
import { CheckCircle2, Clock, Truck, Unlock } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Shell } from '../Shell'
import { ist, post, usePoll } from '../api'
import { Readout } from '../kit'
import { Ring, useToast } from '../ui'
import './yard.css'

const SPAN_MIN = 120
const bayNo = (b: any) => (b.name?.split(' bay ')[1] ? `Bay ${b.name.split(' bay ')[1]}` : b.zone_id)
const stateOf = (b: any) => (b.occupied ? 'busy' : b.held ? 'held' : 'free')
const utilOf = (h: any) => Math.round(h.bays.reduce((s: number, b: any) => s + b.utilisation_pct, 0) / Math.max(1, h.bays.length))

/** Top-down dock: apron, bay slots with stripes and wheel stops, a parked van where a bay is occupied, the gate queue. */
function DockPlan({ hub, focus, setFocus }: { hub: any; focus: string | null; setFocus: (z: string) => void }) {
  const n = hub.bays.length
  const W = 560, H = 250, left = 40, bayW = Math.min(150, (W - 150 - left - (n - 1) * 10) / Math.max(1, n))
  const queue = hub.arrivals.slice(0, 5)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="yd-plan" role="img" aria-label={`Dock plan of ${hub.name}`}>
      <defs>
        <pattern id="yd-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="#4cc9f0" opacity="0.28" /></pattern>
        <pattern id="yd-asph" width="18" height="18" patternUnits="userSpaceOnUse"><rect width="18" height="18" fill="#101418" /><circle cx="4" cy="6" r="0.6" fill="#1a2026" /><circle cx="13" cy="14" r="0.6" fill="#1a2026" /></pattern>
      </defs>
      <rect x="0" y="0" width={W} height={H} rx="6" fill="url(#yd-asph)" />
      {/* warehouse wall + dock edge */}
      <rect x="20" y="10" width={W - 40} height="26" rx="2" fill="#1c2329" stroke="#2e3740" />
      <text x="30" y="27" className="yd-plan-t">WAREHOUSE · {hub.name.toUpperCase()}</text>
      <line x1="20" x2={W - 20} y1="38" y2="38" stroke="#f2a93b" strokeWidth="2" strokeDasharray="10 6" opacity="0.7" />
      {hub.bays.map((b: any, i: number) => {
        const x = left + i * (bayW + 10), st = stateOf(b), on = focus === b.zone_id
        const col = st === 'busy' ? '#f2a93b' : st === 'held' ? '#4cc9f0' : '#4fd18b'
        return (
          <g key={b.zone_id} onClick={() => setFocus(b.zone_id)} style={{ cursor: 'pointer' }}>
            <rect x={x} y="44" width={bayW} height="120" rx="2" fill={st === 'held' ? 'url(#yd-hatch)' : 'transparent'} stroke={on ? '#4cc9f0' : '#3a444e'} strokeWidth={on ? 2 : 1} />
            <line x1={x} x2={x} y1="44" y2="164" stroke="#e6e9e4" strokeOpacity="0.55" strokeWidth="2" />
            <line x1={x + bayW} x2={x + bayW} y1="44" y2="164" stroke="#e6e9e4" strokeOpacity="0.55" strokeWidth="2" />
            <rect x={x + bayW / 2 - 16} y="50" width="32" height="5" rx="1.5" fill="#f2a93b" opacity="0.6" />
            <rect x={x + 4} y="40" width={bayW - 8} height="4" fill={col} />
            {st === 'busy' && (
              <g transform={`translate(${x + bayW / 2 - 22},${62})`}>
                <rect width="44" height="86" rx="9" fill="#eef0ee" stroke="#0a0d10" strokeWidth="2" />
                <rect x="5" y="66" width="34" height="13" rx="4" fill="#26303a" />
                <rect x="6" y="6" width="32" height="54" rx="3" fill="#d6dad8" />
                <line x1="22" x2="22" y1="8" y2="58" stroke="#c3c8c5" />
                <rect x="4" y="80" width="36" height="4" rx="1.5" fill="#f2a93b" />
              </g>
            )}
            <text x={x + bayW / 2} y="182" textAnchor="middle" className="yd-plan-b">{bayNo(b)}</text>
            <text x={x + bayW / 2} y="196" textAnchor="middle" className="yd-plan-s" fill={col}>{st === 'busy' ? `${b.wait_min} min wait` : st === 'held' ? 'held' : 'free'}</text>
          </g>
        )
      })}
      {/* gate queue: inbound vans by ETA */}
      <rect x={W - 92} y="44" width="72" height="190" rx="3" fill="#0d1114" stroke="#2e3740" strokeDasharray="4 3" />
      <text x={W - 56} y="60" textAnchor="middle" className="yd-plan-t">GATE</text>
      {queue.map((a: any, i: number) => (
        <g key={a.trip_id} transform={`translate(${W - 80},${70 + i * 32})`}>
          <rect width="48" height="22" rx="4" fill={a.late_min > 0 ? '#2a1f10' : '#12171c'} stroke={a.late_min > 0 ? '#f2a93b' : '#3a444e'} />
          <text x="24" y="15" textAnchor="middle" className="yd-plan-q">{a.vehicle_id}</text>
        </g>
      ))}
      {!queue.length && <text x={W - 56} y="100" textAnchor="middle" className="yd-plan-s" fill="#6b747c">empty</text>}
      <text x="20" y={H - 10} className="yd-plan-s" fill="#6b747c">apron · drive-in from the gate on the right</text>
    </svg>
  )
}

export default function Yard() {
  const { data: board } = usePoll<any>('/api/ops/yard/board', 3000, ['automation', 'command'])
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 4000, ['trip'])
  const { toast, node } = useToast()
  const [hubId, setHubId] = useState<string | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [mins, setMins] = useState(20)
  const [trip, setTrip] = useState('')
  const [alts, setAlts] = useState<any | null>(null)
  const hubs: any[] = useMemo(() => [...(board?.hubs ?? [])].sort((a, b) => b.bays.filter((x: any) => x.occupied).length - a.bays.filter((x: any) => x.occupied).length || utilOf(b) - utilOf(a)), [board])
  const hub = hubs.find((h) => h.hub === hubId) ?? hubs[0]
  const now = board?.clock_utc ? new Date(board.clock_utc).getTime() : Date.now()
  const t0 = now - 15 * 60000
  const pct = (ms: number) => Math.max(0, Math.min(100, ((ms - t0) / (SPAN_MIN * 60000)) * 100))
  const ticks = Array.from({ length: 9 }, (_, i) => t0 + i * 15 * 60000)
  const trips: any[] = fleet?.trips ?? []
  const allBays = hubs.flatMap((h) => h.bays)
  const busy = allBays.filter((b: any) => b.occupied).length
  const waits = allBays.filter((b: any) => b.occupied).map((b: any) => b.wait_min)
  const inbound30 = hubs.reduce((s, h) => s + h.arrivals.filter((a: any) => a.eta && new Date(a.eta).getTime() - now < 30 * 60000).length, 0)
  const peakIdx = hub ? hub.hourly_utilisation.indexOf(Math.max(...hub.hourly_utilisation)) : -1
  const nowHour = new Date(now).getUTCHours() + 5 + (new Date(now).getUTCMinutes() >= 30 ? 1 : 0)

  async function hold(zone_id: string, startMs: number) {
    const t = trips.find((x) => x.trip_id === trip)
    const r = await fetch('/api/ops/yard/holds', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ zone_id, start: new Date(startMs).toISOString(), minutes: mins, trip_id: t?.trip_id, vehicle_id: t?.vehicle_id }) })
    const out = await r.json().catch(() => ({}))
    if (r.status === 201) { toast(`Held ${zone_id} at ${ist(new Date(startMs).toISOString())} for ${mins} min`); setAlts(null) }
    else if (r.status === 409) { setAlts({ zone_id, ...out }); toast('Slot taken: nearest free intervals below') }
    else toast(`Not allowed: ${String(out.reason ?? r.status).replace(/_/g, ' ').toLowerCase()}`)
  }
  async function act(id: number, a: string) { await post(`/api/ops/yard/holds/${id}/${a}`).then(() => toast(a === 'convert' ? 'Arrived: hold converted' : 'Hold released')).catch(() => toast('Not applied')) }

  return (
    <Shell theme="ops" title="Yard">
      <div className="yd">
        <aside className="yd-rail" aria-label="Hubs ranked by pressure">
          <h1>Loading bays</h1>
          <ol className="yd-hubs">
            {hubs.map((h) => {
              const util = utilOf(h)
              const occ = h.bays.filter((b: any) => b.occupied).length
              return (
                <li key={h.hub}><button className={hub?.hub === h.hub ? 'on' : ''} onClick={() => { setHubId(h.hub); setFocus(null); setAlts(null) }}>
                  <Ring value={util} size={36} stroke={4} color={util > 85 ? 'var(--warn)' : 'var(--sel)'} label={`${util}`} />
                  <span className="yd-hub-name"><b>{h.name.replace(' hub', '').replace(' (Navi Mumbai)', '')}</b><small>{h.arrivals.length} inbound · {occ}/{h.bays.length} occupied</small></span>
                  <span className="yd-pills">{h.bays.map((b: any) => <i key={b.zone_id} className={stateOf(b)} title={`${b.zone_id} ${stateOf(b)}`} />)}</span>
                </button></li>
              )
            })}
            {!hubs.length && [0, 1, 2, 3, 4].map((i) => <li key={i} className="skel" style={{ height: 48 }} />)}
          </ol>
        </aside>

        {hub && (
          <section className="yd-main">
            <header className="yd-head">
              <div className="yd-title"><h2>{hub.name}</h2><p className="muted">Live bay state from the stream, hourly history seeded synthetic</p></div>
              <dl className="yd-kpis">
                <div><dt>Bays busy</dt><dd><Readout value={board ? busy : null} /><small>/{allBays.length}</small></dd></div>
                <div><dt>Worst wait</dt><dd className={waits.length && Math.max(...waits) > 10 ? 'warn' : ''}>{waits.length ? `${Math.max(...waits)}` : '0'}<small> min</small></dd></div>
                <div><dt>Inbound 30 min</dt><dd><Readout value={board ? inbound30 : null} /></dd></div>
              </dl>
              <div className="yd-ctrl">
                <label>Hold for <select value={trip} onChange={(e) => setTrip(e.target.value)}><option value="">no delivery</option>{trips.map((t) => <option key={t.trip_id} value={t.trip_id}>{t.delivery_id} · {t.vehicle_id}</option>)}</select></label>
                <div className="seg">{[10, 20, 30].map((m) => <button key={m} className={mins === m ? 'on' : ''} onClick={() => setMins(m)}>{m} min</button>)}</div>
              </div>
            </header>

            <div className="yd-top">
              <div className="card yd-plan-card">
                <DockPlan hub={hub} focus={focus} setFocus={setFocus} />
              </div>
              <div className="yd-side">
                <div className="yd-insts">
                  {hub.bays.map((b: any) => {
                    const st = stateOf(b)
                    return (
                      <button key={b.zone_id} className={`yd-inst s-${st} ${focus === b.zone_id ? 'on' : ''}`} onClick={() => setFocus(b.zone_id)}>
                        <Ring value={b.utilisation_pct} size={52} stroke={6} color={b.utilisation_pct > 85 ? 'var(--warn)' : 'var(--sel)'} label={`${b.utilisation_pct}`} />
                        <span><b>{bayNo(b)}</b><small className="mono">{b.zone_id}</small></span>
                        <dl><div><dt>Served</dt><dd>{b.served_today}</dd></div><div><dt>Dwell</dt><dd>{b.avg_dwell_min}m</dd></div><div><dt>Fits</dt><dd>{b.max_vehicle_length_m}m</dd></div></dl>
                      </button>
                    )
                  })}
                </div>
                <div className="card yd-queue">
                  <h3><Truck size={14} />Inbound <span className="chip">{hub.arrivals.length}</span></h3>
                  <ol>
                    {hub.arrivals.map((a: any) => (
                      <li key={a.trip_id}><b className="mono">{a.vehicle_id}</b><span>{a.delivery_id}<small className="mono">{a.zone_id}</small></span>
                        <em className={`mono ${a.late_min > 0 ? 'tone-high' : 'tone-routine'}`}><Clock size={11} />{a.eta ? ist(a.eta) : '--'}{a.late_min > 0 ? ` +${Math.round(a.late_min)}` : ''}</em></li>
                    ))}
                    {!hub.arrivals.length && <li className="muted">No vans inbound.</li>}
                  </ol>
                </div>
              </div>
            </div>

            <div className="card yd-gantt">
              <h3>Bay timeline <span className="muted">click an empty slot to hold it for {mins} min · inbound ETAs as markers · now −15 → +{SPAN_MIN - 15} min</span></h3>
              <div className="yd-tl">
                <div className="yd-axis">{ticks.map((t) => <span key={t} style={{ left: `${pct(t)}%` }}>{ist(new Date(t).toISOString())}</span>)}</div>
                {hub.bays.map((b: any) => (
                  <div className={`yd-lane ${focus === b.zone_id ? 'on' : ''}`} key={b.zone_id}>
                    <div className="yd-lbl"><i className={`yd-lamp ${stateOf(b)}`} /><b>{bayNo(b)}</b></div>
                    <div className="yd-track" role="button" tabIndex={0} aria-label={`Hold ${b.zone_id}`} onClick={(e) => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                      hold(b.zone_id, Math.round((t0 + ((e.clientX - r.left) / r.width) * SPAN_MIN * 60000) / 300000) * 300000)
                    }}>
                      {b.occupied > 0 && <span className="yd-occ" style={{ left: `${pct(now - 10 * 60000)}%`, width: `${pct(now + (b.wait_min ?? 0) * 60000) - pct(now - 10 * 60000)}%` }}>occupied</span>}
                      <i className="yd-now" style={{ left: `${pct(now)}%` }} />
                      {hub.arrivals.filter((a: any) => a.zone_id === b.zone_id && a.eta).map((a: any) => (
                        <span key={a.trip_id} className={`yd-eta ${a.late_min > 0 ? 'late' : ''}`} style={{ left: `${pct(new Date(a.eta).getTime())}%` }} title={`${a.vehicle_id} ETA ${ist(a.eta)}`}><i />{a.vehicle_id}</span>
                      ))}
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

            <div className="card yd-heat">
              <h3>Bay time in use by hour <span className="muted">today, this hub</span></h3>
              <div className="yd-heat-row" role="list">
                {hub.hourly_utilisation.map((u: number, i: number) => {
                  const h = hub.hours[i]
                  return (
                    <div key={i} role="listitem" className={`yd-hc ${i === peakIdx ? 'peak' : ''} ${h === nowHour ? 'now' : ''}`} style={{ ['--u' as any]: u / 100 }} title={`${String(h).padStart(2, '0')}:00 · ${u}% of bay time in use`}>
                      <b>{u}</b><small>{String(h).padStart(2, '0')}</small>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        )}
      </div>
      {node}
    </Shell>
  )
}
