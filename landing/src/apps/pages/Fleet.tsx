import { Battery, CalendarPlus, FileCheck2, FileWarning, Gauge, HeartPulse, ShieldCheck, Thermometer, Truck, Wrench } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Shell } from '../Shell'
import { API, get, usePoll } from '../api'
import { Ring, Spark, tone } from '../ui'
import './fleet.css'

type Pack = { title: string; icon: any; path: (vid: string) => string }
const PACKS: Pack[] = [
  { title: 'Warranty pre-assessment', icon: FileCheck2, path: (v) => `/api/runs/current/vehicles/${v}/warranty` },
  { title: 'Battery usage certificate', icon: Battery, path: (v) => `/api/runs/current/vehicles/${v}/battery-certificate` },
  { title: 'Driver fair score', icon: ShieldCheck, path: (v) => `/api/runs/current/vehicles/${v}/fair-score` },
  { title: 'Insurance FNOL draft', icon: FileWarning, path: (v) => `/api/runs/current/vehicles/${v}/fnol` },
]

/** Rolling per-vehicle history of live readings (client-side, from the 2 s live feed). */
function useFleetHistory(vehicles: any[] | undefined) {
  const ref = useRef(new Map<string, { temp: number[]; soc: number[]; speed: number[] }>())
  const [, bump] = useState(0)
  useEffect(() => {
    if (!vehicles) return
    for (const v of vehicles) {
      const h = ref.current.get(v.vehicle_id) ?? { temp: [], soc: [], speed: [] }
      const temp = v.battery_temp_c ?? v.engine_temp_c
      if (temp != null) h.temp = [...h.temp, temp].slice(-60)
      if (v.soc_pct != null) h.soc = [...h.soc, v.soc_pct].slice(-60)
      h.speed = [...h.speed, v.speed_kph ?? 0].slice(-60)
      ref.current.set(v.vehicle_id, h)
    }
    bump((x) => x + 1)
  }, [vehicles])
  return ref.current
}

export default function Fleet() {
  const { data: live } = usePoll<any>('/api/geo/live', 2000)
  const { data: prog } = usePoll<any[]>('/api/ops/maintenance', 4000)
  const { data: anom } = usePoll<any[]>('/api/ai/anomalies', 4000)
  const { data: metrics } = usePoll<any>('/api/ml/metrics', 600000)
  const hist = useFleetHistory(live?.vehicles)
  const [sel, setSel] = useState<string | null>(null)
  const [pack, setPack] = useState<{ title: string; data: any } | null>(null)
  const vehicles: any[] = live?.vehicles ?? []
  const P = (vid: string) => prog?.find((p) => p.vehicle_id === vid)
  const A = (vid: string) => anom?.find((a) => a.vehicle_id === vid)
  const cur = sel ?? vehicles[0]?.vehicle_id
  const pull = (prog ?? []).filter((p) => p.recommended_action === 'pull from service now').length
  const flagged = (anom ?? []).filter((a) => a.flagged).length

  useEffect(() => { setPack(null) }, [cur])
  async function open(p: Pack) { if (!cur) return; setPack({ title: p.title, data: null }); setPack({ title: p.title, data: await get(p.path(cur)).catch(() => ({ error: 'unavailable' })) }) }

  return (
    <Shell theme="ops" title="Fleet">
      <div className="page">
        <header className="page-h">
          <div><h1>Fleet health</h1><p>Every van’s live readings, how fast each is trending toward a fault, and the packets a workshop, OEM or insurer needs — before the breakdown, not after.</p></div>
          <a className="btn" href={`${API}/api/export/service-bookings.ics`} download><CalendarPlus size={15} />Export service bookings (.ics)</a>
        </header>
        <div className="grid g-4">
          <div className="card stat"><h3><Truck size={14} />In service</h3><b>{vehicles.length - pull}/{vehicles.length || '—'}</b><small>vans fit to run</small></div>
          <div className="card stat"><h3><Wrench size={14} />Pull now</h3><b className={pull ? 'tone-urgent' : ''}>{pull}</b><small>crossing critical at current trend</small></div>
          <div className="card stat"><h3><HeartPulse size={14} />ML anomalies</h3><b className={flagged ? 'tone-high' : ''}>{flagged}</b><small>isolation forest per powertrain</small></div>
          <div className="card stat"><h3><Gauge size={14} />ETA model</h3><b>{metrics?.eta_mae_min?.ml_corrected ?? '—'} min</b><small>MAE vs {metrics?.eta_mae_min?.gps_deadline_only ?? '—'} GPS-only · AUC {metrics?.late_detection?.mlp_auc ?? '—'}</small></div>
        </div>

        <div className="fl-grid">
          <div className="fl-cards">
            {vehicles.map((v) => {
              const p = P(v.vehicle_id), a = A(v.vehicle_id), h = hist.get(v.vehicle_id)
              const t = p?.temperature, ttc = t?.minutes_to_critical
              const isEv = v.type === 'ev'
              const temp = isEv ? v.battery_temp_c : v.engine_temp_c
              const tc = t ? tone(temp ?? 0, t.warn, t.crit) : 'var(--live)'
              const urgent = p?.recommended_action === 'pull from service now'
              return (
                <button key={v.vehicle_id} className={`fl-card ${cur === v.vehicle_id ? 'on' : ''} ${urgent ? 'urgent' : a?.flagged ? 'warn' : ''}`} onClick={() => setSel(v.vehicle_id)}>
                  <div className="fl-top">
                    <div><b className="mono">{v.vehicle_id}</b><small>{isEv ? 'Electric van' : 'Diesel van'} · {Math.round(v.speed_kph)} km/h</small></div>
                    <span className={`chip ${urgent ? 'crit' : a?.flagged ? 'warn' : 'live'}`}>{urgent ? 'Pull now' : a?.flagged ? 'Watch' : 'Healthy'}</span>
                  </div>
                  <div className="fl-gauges">
                    <div className="fl-g"><Ring value={temp ?? 0} max={t?.crit ?? 120} size={58} color={tc} label={temp != null ? `${Math.round(temp)}°` : '—'} /><small><Thermometer size={11} />{isEv ? 'Battery' : 'Engine'}</small></div>
                    {isEv && <div className="fl-g"><Ring value={v.soc_pct ?? 0} size={58} color={tone(v.soc_pct ?? 0, 30, 15, false)} label={v.soc_pct != null ? `${Math.round(v.soc_pct)}%` : '—'} /><small><Battery size={11} />Charge</small></div>}
                    <div className="fl-g"><Ring value={(a?.anomaly_score ?? 0) * 100} size={58} color={a?.flagged ? 'var(--warn)' : 'var(--sel)'} label={a ? a.anomaly_score.toFixed(2) : '—'} /><small><HeartPulse size={11} />Anomaly</small></div>
                  </div>
                  <div className="fl-spark"><small>temperature trend</small><Spark data={h?.temp ?? []} w={240} h={34} color={tc} /></div>
                  <div className="fl-ttc">
                    {ttc != null ? <><b className={`mono ${ttc < 5 ? 'tone-urgent' : ttc < 30 ? 'tone-high' : ''}`}>{ttc < 1 ? '<1' : ttc.toFixed(0)} min</b><small>to critical at {t.slope_per_min > 0 ? '+' : ''}{t.slope_per_min.toFixed(1)}/min · fit r² {t.r2}</small></>
                      : <small>Stable — no threshold crossing projected</small>}
                  </div>
                </button>
              )
            })}
            {!vehicles.length && [0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 260 }} />)}
          </div>

          <aside className="card fl-side">
            <h3>{cur ?? '—'} · documents & actions</h3>
            {cur && (() => {
              const p = P(cur), a = A(cur)
              return <>
                <div className="rows">
                  <div className="row"><Wrench size={16} /><div><b>{p?.recommended_action ?? '—'}</b><small>trend prognosis from the last {p?.temperature?.samples ?? 0} samples</small></div><span /></div>
                  {p?.vibration && <div className="row"><Gauge size={16} /><div><b>Vibration {p.vibration.current} g</b><small>{p.vibration.slope_per_min > 0 ? 'rising' : 'steady'} · {p.vibration.confidence} confidence</small></div><span /></div>}
                  {a && <div className="row"><HeartPulse size={16} /><div><b>Anomaly {a.anomaly_score.toFixed(2)}</b><small>{Object.entries(a.features ?? {}).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(' · ')}</small></div><span /></div>}
                </div>
                <div className="sec">Generate</div>
                <div className="fl-packs">{PACKS.map((p) => <button key={p.title} className={`btn ${pack?.title === p.title ? 'primary' : ''}`} onClick={() => open(p)}><p.icon size={15} />{p.title}</button>)}</div>
                {pack && (
                  <div className="fl-pack">
                    {!pack.data ? <div className="skel" style={{ height: 120 }} /> : <>
                      {['verdict', 'grade', 'fair_score', 'status', 'usage_score', 'recommended_action', 'message', 'residual_value_signal', 'note'].filter((k) => pack.data[k] != null).map((k) => (
                        <div key={k} className="kvr"><small>{k.replace(/_/g, ' ')}</small><b>{String(pack.data[k])}</b></div>
                      ))}
                      {pack.data.integrity && <small className="mono muted">sha256 {pack.data.integrity.sha256.slice(0, 16)}… · tamper-evident</small>}
                      {pack.data.disclaimer && <small className="muted">{pack.data.disclaimer}</small>}
                    </>}
                  </div>
                )}
              </>
            })()}
          </aside>
        </div>
      </div>
    </Shell>
  )
}
