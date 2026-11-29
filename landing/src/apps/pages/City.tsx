import { CloudRain, ExternalLink, Newspaper, Thermometer, Waves, Wind } from 'lucide-react'
import { useMemo, useState } from 'react'
import { MapView, type Point, type Van } from '../MapView'
import { useTwinData } from '../twin/data'
import { TwinLegend } from '../twin/TwinLegend'
import { Shell } from '../Shell'
import { usePoll } from '../api'
import { Columns, Line, SERIES } from '../charts'
import './city.css'

const AQI = (v?: number | null) => v == null ? ['—', ''] : v <= 50 ? ['Good', 'live'] : v <= 100 ? ['Moderate', 'live'] : v <= 150 ? ['Unhealthy for sensitive', 'warn'] : v <= 200 ? ['Unhealthy', 'crit'] : ['Very unhealthy', 'crit']
const TAG = ['all', 'flood', 'traffic', 'closure', 'accident'] as const

export default function City() {
  const { data } = usePoll<any>('/api/city/live', 20000, ['alert'])
  const { data: news } = usePoll<any>('/api/city/news', 300000)
  const { data: live } = usePoll<any>('/api/geo/live', 3000)
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 5000, ['trip'])
  const tw = useTwinData(fleet, live)
  const { data: pulse } = usePoll<any>('/api/city/pulse', 8000, ['cityalert'])
  const { data: emg } = usePoll<any>('/api/emergency', 4000, ['cityalert'])
  const inc = emg?.incidents?.[0]
  const tide = pulse?.tide
  const [tag, setTag] = useState<(typeof TAG)[number]>('all')
  const w = data?.weather ?? {}, air = data?.air ?? {}
  const [aqiLabel, aqiTone] = AQI(air.us_aqi)
  const vans: Van[] = (live?.vehicles ?? []).map((v: any) => ({ ...v, tone: v.speed_kph < 8 && v.trip_id ? 'high' : '' }))
  const points: Point[] = useMemo(() => (data?.hotspots ?? []).map((h: any) => ({ id: h.id, lat: h.lat, lon: h.lon, kind: h.active ? 'flood' : 'bay', label: `${h.name}${h.active ? ' — flooding confirmed by probes' : ' — watched low point'}` })), [JSON.stringify(data?.hotspots?.map((h: any) => h.active))])
  const outlook: any[] = data?.outlook ?? []
  const arts = (news?.articles ?? []).filter((a: any) => tag === 'all' || a.tags.includes(tag))
  const crawling = vans.filter((v) => v.tone === 'high').length

  return (
    <Shell theme="ops" title="City">
      <div className="ct">
        <section className="ct-map">
          <MapView theme="dark" vans={vans} points={inc ? [...points, { id: inc.incident_id, lat: inc.lat, lon: inc.lon, kind: 'issue', tone: 'urgent', label: `Crash · ${inc.vehicle_id}` }, { id: 'hosp', lat: inc.hospital.lat, lon: inc.hospital.lon, kind: 'charger', label: inc.hospital.name }] : points} lines={inc ? [{ id: 'corridor', coords: inc.corridor.map((c: number[]) => [c[1], c[0]]), color: '#ff5468', width: 5, dashed: true }] : []} zoom={10.8} pitch={50} twin={tw.twin} />
          <TwinLegend layers={tw.layers} onChange={tw.setLayers} />
          <div className="ct-legend"><span><i className="pin flood" />flooding confirmed</span><span><i className="pin bay" />watched low point</span><span><i className="van-dot high" />van crawling &lt; 8 km/h</span></div>
        </section>
        <aside className="ct-side">
          <header><h1>City conditions</h1><p className="muted">Live public data fused with what {live?.vehicles?.length ?? '—'} vans sense on the road.</p></header>

          <div className="ct-now">
            <div><Thermometer size={16} /><b className="mono">{w.temperature_c != null ? `${Math.round(w.temperature_c)}°` : '—'}</b><small>feels {w.apparent_c != null ? `${Math.round(w.apparent_c)}°` : '—'}</small></div>
            <div><CloudRain size={16} /><b className="mono">{w.rain_mm_h ?? '—'}</b><small>mm/h now</small></div>
            <div><Wind size={16} /><b className="mono">{w.wind_kmh != null ? Math.round(w.wind_kmh) : '—'}</b><small>km/h wind</small></div>
            <div className={`aqi ${aqiTone}`}><Waves size={16} /><b className="mono">{air.us_aqi ?? '—'}</b><small>US AQI · {aqiLabel}</small></div>
          </div>

          {inc && (
            <div className="ct-sec ct-emg">
              <h2>Golden hour · {inc.vehicle_id} crash <span className="chip crit">{inc.severity}</span></h2>
              <ol className="ct-list">
                <li><span className="dot s-alert" /><div><b>Ambulance from {inc.hospital.name}</b><small>{inc.hospital.km} km · arrives in ~{inc.golden_hour.ambulance_eta_min} min · at hospital in ~{inc.golden_hour.to_hospital_min} min {inc.golden_hour.within_golden_hour ? '(within the golden hour)' : '(OUTSIDE the golden hour)'}</small></div></li>
                <li><span className="dot s-watch" /><div><b>Corridor cleared</b><small>{inc.yielding.length ? `${inc.yielding.join(', ')} asked to yield` : 'no fleet vans on the corridor'} · red dashed line on the map</small></div></li>
                <li><span className="dot s-ok" /><div><b>Insurer notified</b><small>first notice of loss sealed with the crash evidence → ShieldSure</small></div></li>
              </ol>
              <p className="muted ct-cap">Decided in the pulse-city Condense transform from the van's impact sensor. Simulated: real emergencies go to 108/112.</p>
            </div>
          )}
          <div className="ct-sec">
            <h2>Next 24 hours</h2>
            <Columns label="Forecast rain by hour" unit=" mm" height={110} data={outlook.map((o) => ({ x: o.t, y: o.rain_mm, tip: `${o.t} · ${o.rain_mm} mm · ${o.rain_prob}% chance` }))} />
            <h2 style={{ marginTop: 18 }}>Feels-like temperature</h2>
            <Line label="Feels-like temperature next 24 h" height={110} color={SERIES[1]} unit="°" points={outlook.map((o) => ({ x: o.t, y: o.feels_c }))} yMin={Math.floor(Math.min(...outlook.map((o) => o.feels_c), 20) / 5) * 5} />
            <h2 style={{ marginTop: 18 }}>Air quality today <span className="muted" style={{ fontWeight: 500 }}>US AQI</span></h2>
            <Columns label="US AQI by hour" height={110} data={(data?.aq_hourly ?? []).map((a: any) => ({ x: a.t, y: a.aqi ?? 0, tip: `${a.t} · AQI ${a.aqi} · PM2.5 ${a.pm2_5}` }))} tone={(d) => (d.y > 150 ? 'var(--crit)' : d.y > 100 ? 'var(--warn)' : 'var(--live)')} />
            <p className="muted ct-cap">{data?.attribution}</p>
          </div>

          <div className="ct-sec">
            <h2>Flood risk ahead <span className="cdn-tag">pulse-city · tide × rain × probes</span></h2>
            {tide?.series?.length ? <Line label="Sea level off Mumbai, next 24 h" height={100} color={SERIES[0]} unit=" m" points={tide.series.map((x: any) => ({ x: x.t, y: x.m }))} /> : <p className="muted">Live tide unavailable right now{tide?.error ? ` (${tide.error})` : ''}.</p>}
            <p className="muted ct-cap">Tide now {tide?.now_m ?? '—'} m · next 2 h max {tide?.next2h_max_m ?? '—'} m. {tide?.attribution ?? ''}</p>
            <ol className="ct-list">
              {(pulse?.alerts ?? []).slice(0, 8).map((a: any) => (
                <li key={a.event_id}><span className={`dot ${a.event_type.endsWith('cleared') ? 's-ok' : 's-alert'}`} /><div>
                  <b>{a.event_type === 'flood.risk' ? `Flood risk: ${a.payload.name}` : a.event_type === 'flood.risk_cleared' ? `Cleared: ${a.payload.name}` : a.event_type === 'security.alert' ? `Cargo Shield: ${a.payload.code?.replaceAll('_', ' ').toLowerCase()} · ${a.payload.vehicle_id}` : a.event_type === 'welfare.heat' ? `Heat & air: cool-down suggested · ${a.payload.vehicle_id}` : `Break suggested · ${a.payload.vehicle_id}`}</b>
                  <small>{a.payload.components ? `F ${a.payload.components.F} = rain ${a.payload.components.rain} · tide ${a.payload.components.tide} · probes ${a.payload.components.probe} (${a.payload.probes} vans)` : a.payload.advice ?? a.payload.note ?? ''}</small></div></li>
              ))}
              {!pulse?.alerts?.length && <li className="muted">No city risk open. Opens when heavy rain meets a high tide, before the water arrives.</li>}
            </ol>
          </div>

          <div className="ct-sec">
            <h2>Road hazards sensed by the fleet <span className="chip">{data?.hazards?.length ?? 0} active</span></h2>
            <ol className="ct-list">
              {(data?.hazards ?? []).map((h: any) => (
                <li key={h.id}><span className="dot s-alert" /><div><b>{h.name}</b><small>{h.distinct_vehicles} vans at {h.mean_speed_kph} km/h (normal {h.baseline_speed_kph}) · rain {h.rain_mm_h} mm/h · {Math.round(h.confidence * 100)}% confidence</small></div></li>
              ))}
              {!data?.hazards?.length && <li className="muted">No flooding confirmed right now · {crawling} vans crawling anywhere in the city.</li>}
            </ol>
          </div>

          <div className="ct-sec">
            <h2><Newspaper size={15} />Live news affecting roads</h2>
            <div className="seg ct-tags">{TAG.map((t) => <button key={t} className={tag === t ? 'on' : ''} onClick={() => setTag(t)}>{t}</button>)}</div>
            <ol className="ct-news">
              {arts.slice(0, 12).map((a: any, i: number) => (
                <li key={i}><a href={a.url} target="_blank" rel="noreferrer"><b>{a.title}</b><small>{a.domain} · {a.seen?.slice(0, 8)}{a.tags.length ? ` · ${a.tags.join(', ')}` : ''}</small><ExternalLink size={13} /></a></li>
              ))}
              {news && !arts.length && <li className="muted">{news.source === 'fallback' ? 'News feed (GDELT) is not reachable right now — retrying in a few minutes.' : 'No matching stories in the last 3 days.'}</li>}
              {!news && <li className="skel" style={{ height: 80 }} />}
            </ol>
            <p className="muted ct-cap">Headlines via the GDELT Project DOC 2.0 API (open, no key); links go to the publishers.</p>
          </div>
        </aside>
      </div>
    </Shell>
  )
}
