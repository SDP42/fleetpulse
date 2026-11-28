import { Bell, CalendarClock, Check, CloudRain, Lock, MapPin, Package, ShieldCheck, Truck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { MapView, type Line, type Point } from '../MapView'
import { Shell } from '../Shell'
import { ist, post, usePoll } from '../api'
import { useToast } from '../ui'
import './track.css'

const STEPS = [
  { id: 'assigned', label: 'Confirmed', icon: Package },
  { id: 'en_route', label: 'On the way', icon: Truck },
  { id: 'near', label: 'Nearby', icon: MapPin },
  { id: 'delivered', label: 'Delivered', icon: Check },
]

export default function Track() {
  const { token } = useParams()
  const nav = useNavigate()
  const { data: links } = usePoll<any[]>('/api/track-links', 8000)
  useEffect(() => { if (!token && links?.[0]) nav(`/track/${links[0].token}`, { replace: true }) }, [token, links?.[0]?.token])
  const { data: t, error } = usePoll<any>(token ? `/api/track/${token}` : null, 3000, ['trip', 'automation'])
  const { toast, node } = useToast()
  const [chosen, setChosen] = useState<string | null>(null)
  const [notify, setNotify] = useState(false)

  const near = t && t.remaining_km <= 1.5
  const done = (id: string) => id === 'near' ? near || t?.status === 'delivered' : t?.stages?.find((s: any) => s.id === id)?.done
  const pct = t ? Math.max(4, Math.min(100, (1 - t.remaining_km / Math.max(t.remaining_km, t.route_km ?? 0, 0.1)) * 100)) : 0
  const points: Point[] = useMemo(() => [
    ...(t?.drop ? [{ id: 'drop', lat: t.drop.lat, lon: t.drop.lon, kind: 'drop' as const, label: 'Your delivery point' }] : []),
  ], [t?.drop?.lat])
  // privacy circle (~500 m) instead of an exact van position
  const lines: Line[] = useMemo(() => {
    if (!t?.van_approx) return []
    const { lat, lon } = t.van_approx, r = 0.5 / 111, k = Math.cos((lat * Math.PI) / 180)
    const ring = Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * 2 * Math.PI; return [lon + (r * Math.cos(a)) / k, lat + r * Math.sin(a)] as [number, number] })
    return [{ id: 'privacy', coords: ring, color: '#00897b', width: 2, dashed: true, opacity: 0.9 }]
  }, [t?.van_approx?.lat, t?.van_approx?.lon])
  const fit = t?.drop && t?.van_approx ? [[t.drop.lon, t.drop.lat], [t.van_approx.lon, t.van_approx.lat]] as [number, number][] : null

  async function choose(option: string, new_deadline?: string) {
    try { await post(`/api/track/${token}`, { option, new_deadline }); setChosen(option); toast('Thanks — your choice reached the dispatcher and the driver.') }
    catch { toast('Could not save — please try again.') }
  }

  return (
    <Shell theme="field" title="Track">
      <div className="trk">
        {links && links.length > 1 && (
          <div className="trk-demo" aria-label="Demo: pick a delivery">
            <small>Demo · each customer gets their own signed link</small>
            <div className="seg">{links.map((l) => <button key={l.token} className={l.token === token ? 'on' : ''} onClick={() => nav(`/track/${l.token}`)}>{l.delivery_id}</button>)}</div>
          </div>
        )}
        {error && <div className="card empty">This tracking link isn’t active right now. It works while the delivery is on its way.</div>}
        {!t && !error && <div className="skel" style={{ height: 420 }} />}
        {t && <>
          <section className="trk-hero card">
            <div className="trk-hero-top">
              <span className={`chip ${t.running_late_min ? 'warn' : 'live'}`}>{t.running_late_min ? `About ${t.running_late_min} min late` : 'On time'}</span>
              <span className="muted mono">#{t.delivery_id}</span>
            </div>
            <small className="muted">Arriving between</small>
            <h1 className="mono">{t.eta_window}</h1>
            <p>{t.message} <span className="muted">Promised by {t.promised_by}.</span></p>
            <ol className="trk-steps">
              {STEPS.map((s, i) => (
                <li key={s.id} className={done(s.id) ? 'done' : ''}>
                  <span><s.icon size={15} /></span><small>{s.label}</small>
                  {i < STEPS.length - 1 && <i />}
                </li>
              ))}
            </ol>
            <div className="bar" aria-label={`${Math.round(pct)}% of the way`}><i style={{ width: `${pct}%` }} /></div>
            <small className="muted">{t.remaining_km} km to go · {t.load} for {t.customer}</small>
          </section>

          {t.notice && <div className="trk-notice"><CloudRain size={18} /><span>{t.notice}</span></div>}

          <section className="trk-map card">
            <div className="mapbox"><MapView theme="street" points={points} lines={lines} fit={fit} zoom={12} /></div>
            <small className="trk-priv"><Lock size={12} /> {t.privacy}</small>
          </section>

          {t.reschedule_options?.length > 0 && (
            <section className="card">
              <h3><CalendarClock size={15} /> Running late — choose what suits you</h3>
              <div className="trk-opts">
                <button className={`trk-opt ${chosen === 'keep' ? 'on' : ''}`} onClick={() => choose('keep')}><b>Keep today, {t.eta_window}</b><small>We’ll be there as soon as we can</small></button>
                {t.reschedule_options.map((o: any) => (
                  <button key={o.id} className={`trk-opt ${chosen === o.id ? 'on' : ''}`} onClick={() => choose(o.id, o.new_deadline)}><b>{o.label}</b><small>New window — the van is re-planned</small></button>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <h3><ShieldCheck size={15} /> If you’re not in</h3>
            <div className="trk-opts">
              {t.safe_drop_options.map((o: string) => (
                <button key={o} className={`trk-opt ${chosen === o || t.choice?.option === o ? 'on' : ''}`} onClick={() => choose(o)}><b>{o}</b></button>
              ))}
            </div>
            <label className="trk-notify"><input type="checkbox" checked={notify} onChange={(e) => { setNotify(e.target.checked); if (e.target.checked) toast('We’ll ping you 10 minutes before arrival.') }} /> <Bell size={14} /> Tell me 10 minutes before arrival</label>
          </section>

          <section className="card">
            <h3>Updates</h3>
            <ol className="trk-upd">
              {t.updates.slice().reverse().map((u: any, k: number) => <li key={k}><span className="mono">{ist(u.at)}</span>{u.text}</li>)}
              <li><span className="mono">—</span>Your order left the hub and is on the way.</li>
            </ol>
          </section>
        </>}
      </div>
      {node}
    </Shell>
  )
}
