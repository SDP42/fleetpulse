import { AlertOctagon, BatteryMedium, CloudRain, Construction, CornerUpRight, Navigation, ParkingSquare, Repeat, Wrench } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MapView, type Line, type Point } from '../MapView'
import { Shell } from '../Shell'
import { get, post, usePoll } from '../api'
import './driver.css'

const REPORTS = [
  { kind: 'road_blocked', label: 'Road blocked', icon: Construction },
  { kind: 'bay_full', label: 'Bay full', icon: ParkingSquare },
  { kind: 'flooding', label: 'Flooding', icon: CloudRain },
  { kind: 'vehicle_issue', label: 'Vehicle issue', icon: Wrench },
] as const

function HoldButton({ label, icon: Icon, onDone }: { label: string; icon: any; onDone: () => void }) {
  const [p, setP] = useState(0)
  const t = useRef<number | null>(null)
  const start = () => {
    const t0 = performance.now()
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 900)
      setP(k)
      if (k >= 1) { onDone(); setTimeout(() => setP(0), 600); return }
      t.current = requestAnimationFrame(step)
    }
    t.current = requestAnimationFrame(step)
  }
  const stop = () => { if (t.current) cancelAnimationFrame(t.current); if (p < 1) setP(0) }
  return (
    <button className="hold" onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} aria-label={`Hold to report: ${label}`}
      onKeyDown={(e) => e.key === 'Enter' && onDone()}>
      <span className="hold-fill" style={{ transform: `scaleX(${p})` }} />
      <Icon size={20} /><span>{label}</span>
    </button>
  )
}

export default function Driver() {
  const [vid, setVid] = useState(() => localStorage.getItem('fp.driver') || 'EV-07')
  const { data: me } = usePoll<any>(`/api/driver/${vid}`, 3000, ['trip', 'automation'])
  const { data: live } = usePoll<any>('/api/geo/live', 1500)
  const { data: world } = usePoll<any>('/api/geo/world', 600000)
  const [route, setRoute] = useState<any | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => { localStorage.setItem('fp.driver', vid); setRoute(null) }, [vid])
  useEffect(() => {
    let alive = true
    const load = () => get(`/api/geo/compare/${vid}`).then((r) => alive && setRoute(r)).catch(() => {})
    load()
    const id = setInterval(load, 60000)
    return () => { alive = false; clearInterval(id) }
  }, [vid])

  const best = route?.routes?.find((r: any) => r.recommended) ?? route?.routes?.[0]
  const van = live?.vehicles?.find((v: any) => v.vehicle_id === vid)
  const a = me?.assignment
  const lines: Line[] = useMemo(() => best ? [{ id: 'nav', coords: best.geometry, color: '#1565c0', width: 7, opacity: 0.9 }] : [], [best?.id, best?.geometry?.length])
  const points: Point[] = useMemo(() => {
    const pts: Point[] = []
    const r = world?.routes?.[vid]
    if (r) pts.push({ id: 'drop', lat: r.to[0], lon: r.to[1], kind: 'drop', label: r.to_name })
    for (const h of live?.hazards ?? []) pts.push({ id: h.id, lat: h.lat, lon: h.lon, kind: 'flood', label: `${h.name}: flooding` })
    return pts
  }, [world, vid, live?.hazards?.length])

  async function report(kind: string, label: string) {
    try {
      await post(`/api/driver/${vid}/report`, { kind })
      setToast(`${label} reported — dispatch sees it now`)
    } catch { setToast('Could not send — will retry when the signal returns') }
    setTimeout(() => setToast(null), 3000)
  }

  return (
    <Shell theme="field" title="Driver">
      <div className="drv">
        <section className="drv-map">
          <MapView theme="street" vans={van ? [{ ...van, tone: '' }] : []} lines={lines} points={points} selected={vid} follow={vid} zoom={14} pitch={45} fit={best?.geometry} />
          <label className="drv-who">
            <span className="sr">Vehicle</span>
            <select value={vid} onChange={(e) => setVid(e.target.value)}>{['EV-07', 'EV-02', 'EV-03', 'EV-05', 'V-03'].map((v) => <option key={v}>{v}</option>)}</select>
          </label>
          {van && <div className="drv-speed"><b>{Math.round(van.speed_kph ?? 0)}</b><small>km/h</small></div>}
        </section>

        <section className="drv-sheet" aria-label="Your delivery">
          <div className="grab" aria-hidden />
          {me?.handoffs?.map((h: any) => (
            <div key={h.trip_id} className="drv-card handoff"><Repeat size={18} /><div><b>{h.role === 'hand over the load' ? `Hand over ${h.trip_id} to ${h.to}` : `Pick up ${h.trip_id} from ${h.from}`}</b><small>Dispatch approved this handoff</small></div></div>
          ))}
          {me?.hazards_on_route?.length ? <div className="drv-card warn"><AlertOctagon size={18} /><div><b>Flooding on your route</b><small>{me.hazards_on_route.join(', ')} — follow the blue route</small></div></div> : null}

          {a ? (
            <div className="drv-next">
              <div>
                <small>Next drop · {a.delivery_id}</small>
                <h1>{a.customer}</h1>
                <p>{a.bay} · {a.load} · {a.remaining_km} km left</p>
              </div>
              <div className={`drv-eta ${a.late_min > 0 ? 'late' : ''}`}><b>{a.eta}</b><small>{a.late_min > 0 ? `${a.late_min} min late · due ${a.due}` : `due ${a.due}`}</small></div>
            </div>
          ) : <div className="drv-next"><div><small>No active delivery</small><h1>Stand by for dispatch</h1></div></div>}

          {best && (
            <>
              <div className="drv-nav">
                <a className="btn primary big" href={best.nav.google} target="_blank" rel="noreferrer"><Navigation size={18} />Navigate · Google Maps</a>
                <a className="btn" href={best.nav.apple} target="_blank" rel="noreferrer">Apple Maps</a>
                <a className="btn" href={best.nav.waze} target="_blank" rel="noreferrer">Waze</a>
              </div>
              <p className="drv-route">{best.label} · {best.distance_km} km · {best.live_min} min with live conditions{best.conditions.length ? ` · ${best.conditions[0]}` : ''}</p>
              <ol className="drv-steps">
                {best.steps.slice(0, 6).map((s: any, i: number) => <li key={i}><CornerUpRight size={15} /><span>{s.instruction}</span><em>{s.distance_m >= 1000 ? `${(s.distance_m / 1000).toFixed(1)} km` : `${s.distance_m} m`}</em></li>)}
              </ol>
            </>
          )}

          {me?.battery?.soc_pct != null && <div className="drv-batt"><BatteryMedium size={18} /><span>Battery {me.battery.soc_pct}%</span><span className={me.battery.temp_c >= 45 ? 'late' : ''}>{me.battery.temp_c} °C</span></div>}

          <h2 className="drv-h">Report a problem <small>hold to send · only when stopped</small></h2>
          <div className="drv-reports">{REPORTS.map((r) => <HoldButton key={r.kind} label={r.label} icon={r.icon} onDone={() => report(r.kind, r.label)} />)}</div>
          <p className="drv-foot">{route?.attribution} · times IST (simulated clock)</p>
        </section>
        {toast && <div className="drv-toast" role="status">{toast}</div>}
      </div>
    </Shell>
  )
}
