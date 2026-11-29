import { BatteryCharging, Leaf, MapPin, Moon, Navigation, PlugZap, Wallet, Zap } from 'lucide-react'
import { useMemo, useState } from 'react'
import { MapView, type Line, type Point, type Van } from '../MapView'
import { useTwinData } from '../twin/data'
import { Shell } from '../Shell'
import { get, usePoll } from '../api'
import { tone, useToast } from '../ui'
import { FreeEvs } from '../FreeEvs'
import { ChargerTrust } from '../ChargerTrust'
import './energy.css'

const KWH_PER_KM = 0.35 // matches the scenario energy model (vehicle.ev kwh_per_km)
const PACK_KWH = 50

function ring(lat: number, lon: number, km: number): [number, number][] {
  return Array.from({ length: 73 }, (_, i) => {
    const a = (i / 72) * 2 * Math.PI
    return [lon + (km / (111.32 * Math.cos((lat * Math.PI) / 180))) * Math.cos(a), lat + (km / 110.57) * Math.sin(a)]
  })
}

export default function Energy() {
  const { data: live } = usePoll<any>('/api/geo/live', 2000)
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 3000, ['trip'])
  const { data: world } = usePoll<any>('/api/geo/world', 600000)
  const tw = useTwinData(fleet, live)
  const energyTwin = useMemo(() => ({ ...tw.twin, layers: { trails: true, hex: false, infra: true, hazards: false } }), [tw.twin])
  const [arrive, setArrive] = useState(18)
  const [chargers, setChargers] = useState(2)
  const { data: plan } = usePoll<any>(`/api/ops/charging-plan?arrive_hour=${arrive}&chargers=${chargers}`, 15000)
  const evs: any[] = (live?.vehicles ?? []).filter((v: any) => v.type === 'ev')
  const [sel, setSel] = useState<string | null>(null)
  const cur = evs.find((v) => v.vehicle_id === sel) ?? evs[0]
  const [routed, setRouted] = useState<any | null>(null)
  const { toast, node } = useToast()
  const JOBS = [{ n: 'Bandra West', lat: 19.0596, lon: 72.8295 }, { n: 'Lower Parel', lat: 18.995, lon: 72.83 }, { n: 'Ghatkopar East', lat: 19.079, lon: 72.908 }, { n: 'Thane', lat: 19.1972, lon: 72.9561 }, { n: 'Vashi', lat: 19.0771, lon: 72.9986 }]
  const [job, setJob] = useState(JOBS[0])
  const trip = (vid: string) => fleet?.trips?.find((t: any) => t.vehicle_id === vid)

  const rangeKm = (v: any) => Math.max(0, (((v.soc_pct ?? 0) - 10) / 100) * PACK_KWH / KWH_PER_KM)
  const vans: Van[] = evs.map((v) => ({ ...v, tone: (v.soc_pct ?? 100) < 15 ? 'urgent' : (v.soc_pct ?? 100) < 30 ? 'high' : '' }))
  const lines: Line[] = useMemo(() => cur ? [{ id: 'range', coords: ring(cur.lat, cur.lon, rangeKm(cur)), color: '#4fd18b', width: 2, dashed: true, opacity: 0.8 }] : [], [cur?.vehicle_id, Math.round(cur?.soc_pct ?? 0), cur?.lat])
  const points: Point[] = useMemo(() => [
    ...(world?.stations ?? []).map((s: any) => ({ id: s.id, lat: s.lat, lon: s.lon, kind: 'charger' as const, label: `${s.name} · ${s.connector} (fleet partner)` })),
    ...(world?.public_chargers ?? []).map((c: any) => ({ id: c.osm_id, lat: c.lat, lon: c.lon, kind: 'bay' as const, label: `${c.name}${c.operator ? ` · ${c.operator}` : ''} (OpenStreetMap)` })),
  ], [world])

  async function route() { if (!cur) return; setRouted({ loading: true }); setRouted(await get(`/api/runs/current/vehicles/${cur.vehicle_id}/public-chargers/routed`).catch(() => ({ error: true }))) }
  const hours = Array.from({ length: 15 }, (_, i) => (arrive + i) % 24)

  return (
    <Shell theme="ops" title="Energy">
      <div className="page">
        <header className="page-h">
          <div><h1>Energy & charging</h1><p>Will each electric van arrive with enough battery, where can it top up on the way, and what’s the cheapest, cleanest overnight charge that still makes the morning shift?</p></div>
        </header>
        <div className="grid g-4">
          <div className="card stat"><h3><BatteryCharging size={14} />Fleet charge</h3><b>{evs.length ? Math.round(evs.reduce((s, v) => s + (v.soc_pct ?? 0), 0) / evs.length) : '—'}%</b><small>average across {evs.length} EVs</small></div>
          <div className="card stat"><h3><Zap size={14} />Below reserve at arrival</h3><b className="tone-high">{(fleet?.trips ?? []).filter((t: any) => t.vehicle_type === 'ev' && t.arrival_soc_pct < (t.reserve_pct ?? 10)).length}</b><small>trips that need a top-up</small></div>
          <div className="card stat"><h3><Wallet size={14} />Smart-charging saves</h3><b className="tone-routine">₹{plan?.savings?.rs ?? '—'}</b><small>{plan?.savings?.pct_cost ?? '—'}% vs plugging in on arrival</small></div>
          <div className="card stat"><h3><Leaf size={14} />Overnight emissions</h3><b>{plan?.smart?.kgco2e ?? '—'} kg</b><small>CO₂e, hourly grid intensity</small></div>
        </div>

        <div className="en-main">
          <div className="en-list card">
            <h3>Electric vans</h3>
            {evs.map((v) => {
              const t = trip(v.vehicle_id)
              const c = tone(v.soc_pct ?? 0, 30, 15, false)
              return (
                <button key={v.vehicle_id} className={`en-van ${cur?.vehicle_id === v.vehicle_id ? 'on' : ''}`} onClick={() => { setSel(v.vehicle_id); setRouted(null) }}>
                  <div className="en-van-h"><b className="mono">{v.vehicle_id}</b><span className="mono" style={{ color: c }}>{v.soc_pct != null ? `${v.soc_pct.toFixed(0)}%` : '—'}</span></div>
                  <div className="en-batt"><i style={{ width: `${v.soc_pct ?? 0}%`, background: c }} />{t && <em style={{ left: `${t.reserve_pct ?? 10}%` }} title="reserve floor" />}{t && <u style={{ left: `${Math.max(0, t.arrival_soc_pct)}%` }} title="predicted at arrival" />}</div>
                  <small>{t ? <>arrives with <b className={t.arrival_soc_pct < (t.reserve_pct ?? 10) ? 'tone-urgent' : ''}>{t.arrival_soc_pct.toFixed(0)}%</b> · reserve {t.reserve_pct ?? 10}% · {t.remaining_km.toFixed(1)} km left</> : 'idle at depot'} · range ≈ {rangeKm(v).toFixed(0)} km</small>
                </button>
              )
            })}
            <div className="en-legend"><span><i className="l-arr" />predicted at arrival</span><span><i className="l-res" />reserve floor</span></div>
          </div>
          <div className="mapbox en-map">
            <MapView theme="dark" vans={vans} lines={lines} points={points} selected={cur?.vehicle_id} onSelect={setSel} pitch={45} twin={energyTwin} />
            <div className="cmd-legend"><span><i className="pin charger" />fleet partner charger</span><span><i className="pin bay" />public charger (OSM)</span><span><i style={{ width: 14, borderTop: '2px dashed #4fd18b', display: 'inline-block' }} />range to 10 %</span></div>
          </div>
          <div className="card en-side">
            <h3>{cur?.vehicle_id ?? '—'} · top up on the way</h3>
            <button className="btn primary" onClick={route} disabled={!cur}><Navigation size={15} />Find nearest real chargers by road</button>
            {routed?.loading && <div className="skel" style={{ height: 120, marginTop: 10 }} />}
            {routed?.error && <div className="empty">Charger search unavailable (Overpass / OSRM).</div>}
            {routed?.stations && <div className="rows" style={{ marginTop: 10 }}>
              {routed.stations.slice(0, 5).map((s: any) => (
                <div key={s.osm_id} className="row">
                  <MapPin size={16} />
                  <div><b>{s.name}</b><small>{s.road ? `${s.road.distance_km} km · ${Math.round(s.road.free_flow_min)} min by road` : `${s.distance_km} km straight`}{s.fee ? ` · fee ${s.fee}` : ''}</small></div>
                  <a className="btn" href={`https://www.google.com/maps/dir/?api=1&origin=${routed.origin.lat},${routed.origin.lon}&destination=${s.lat},${s.lon}&travelmode=driving`} target="_blank" rel="noreferrer">Go</a>
                </div>
              ))}
            </div>}
            <small className="muted" style={{ display: 'block', marginTop: 10 }}>Public chargers from OpenStreetMap (ODbL) via Overpass; road distance from OSRM.</small>
          </div>
        </div>

        <div className="card">
          <h3><Zap size={14} />Chargers you can trust <span className="muted">status feed vs the fleet's own sessions</span></h3>
          <ChargerTrust />
        </div>

        <div className="card">
          <h3><Zap size={14} />Free EV finder · new job
            <span className="seg">{JOBS.map((j) => <button key={j.n} className={job.n === j.n ? 'on' : ''} onClick={() => setJob(j)}>{j.n}</button>)}</span>
          </h3>
          <FreeEvs lat={job.lat} lon={job.lon} place={job.n} onToast={toast} limit={8} />
        </div>

        <div className="card">
          <h3><Moon size={14} />Overnight plan · {plan?.window ?? ''}
            <span className="en-ctrl">
              <label>arrive <select value={arrive} onChange={(e) => setArrive(+e.target.value)}>{[16, 17, 18, 19, 20, 21].map((h) => <option key={h} value={h}>{h}:00</option>)}</select></label>
              <label>chargers <select value={chargers} onChange={(e) => setChargers(+e.target.value)}>{[1, 2, 3, 4].map((h) => <option key={h}>{h}</option>)}</select></label>
            </span>
          </h3>
          <div className="en-gantt">
            <div className="en-row en-axis"><span />{hours.map((h) => <span key={h} className="mono">{String(h).padStart(2, '0')}</span>)}<span /></div>
            {(plan?.plans ?? []).map((p: any) => (
              <div key={p.vehicle_id} className="en-row">
                <span className="mono">{p.vehicle_id}<small>{p.soc_now.toFixed(0)}→{p.target_soc.toFixed(0)}%</small></span>
                {hours.map((h) => {
                  const s = p.slots.find((x: any) => +x.hour.slice(0, 2) === h)
                  return <span key={h} className={`en-cell ${s ? 'on' : ''} ${h >= 18 && h < 22 ? 'peak' : ''}`} title={s ? `${s.kwh} kWh · ₹${s.rs} · ${s.kgco2e} kg CO₂e` : ''}>{s ? <PlugZap size={12} /> : null}</span>
                })}
                <span className={`chip ${p.ready_for_shift ? 'live' : 'crit'}`}>{p.ready_for_shift ? 'ready 08:00' : 'not ready'}</span>
              </div>
            ))}
          </div>
          <small className="muted">Shaded = evening peak tariff. Plug-in-on-arrival would cost ₹{plan?.plug_in_on_arrival?.cost_rs ?? '—'}; smart plan ₹{plan?.smart?.cost_rs ?? '—'}. {plan?.assumptions}</small>
        </div>
      </div>
      {node}
    </Shell>
  )
}
