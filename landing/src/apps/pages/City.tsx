import { CloudRain, ExternalLink, Newspaper, Thermometer, Waves, Wind } from 'lucide-react'
import { useMemo, useState } from 'react'
import { MapView, type Point, type Van } from '../MapView'
import { Shell } from '../Shell'
import { usePoll } from '../api'
import './city.css'

const AQI = (v?: number | null) => v == null ? ['—', ''] : v <= 50 ? ['Good', 'live'] : v <= 100 ? ['Moderate', 'live'] : v <= 150 ? ['Unhealthy for sensitive', 'warn'] : v <= 200 ? ['Unhealthy', 'crit'] : ['Very unhealthy', 'crit']
const TAG = ['all', 'flood', 'traffic', 'closure', 'accident'] as const

export default function City() {
  const { data } = usePoll<any>('/api/city/live', 20000, ['alert'])
  const { data: news } = usePoll<any>('/api/city/news', 300000)
  const { data: live } = usePoll<any>('/api/geo/live', 3000)
  const [tag, setTag] = useState<(typeof TAG)[number]>('all')
  const w = data?.weather ?? {}, air = data?.air ?? {}
  const [aqiLabel, aqiTone] = AQI(air.us_aqi)
  const vans: Van[] = (live?.vehicles ?? []).map((v: any) => ({ ...v, tone: v.speed_kph < 8 && v.trip_id ? 'high' : '' }))
  const points: Point[] = useMemo(() => (data?.hotspots ?? []).map((h: any) => ({ id: h.id, lat: h.lat, lon: h.lon, kind: h.active ? 'flood' : 'bay', label: `${h.name}${h.active ? ' — flooding confirmed by probes' : ' — watched low point'}` })), [JSON.stringify(data?.hotspots?.map((h: any) => h.active))])
  const outlook: any[] = data?.outlook ?? []
  const maxRain = Math.max(1, ...outlook.map((o) => o.rain_mm))
  const arts = (news?.articles ?? []).filter((a: any) => tag === 'all' || a.tags.includes(tag))
  const crawling = vans.filter((v) => v.tone === 'high').length

  return (
    <Shell theme="ops" title="City">
      <div className="ct">
        <section className="ct-map">
          <MapView theme="dark" vans={vans} points={points} zoom={10.8} />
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

          <div className="ct-sec">
            <h2>Next 24 hours</h2>
            <div className="ct-rain" role="img" aria-label="Hourly rain forecast">
              {outlook.map((o, i) => (
                <div key={i} title={`${o.t}: ${o.rain_mm} mm, ${o.rain_prob}% chance, ${o.temp_c}°C`}>
                  <i style={{ height: `${Math.max(3, (o.rain_mm / maxRain) * 100)}%`, opacity: 0.35 + (o.rain_prob ?? 0) / 160 }} />
                  {i % 3 === 0 && <small className="mono">{o.t}</small>}
                </div>
              ))}
            </div>
            <p className="muted ct-cap">Bars = forecast rain (mm), opacity = probability. {data?.attribution}</p>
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
