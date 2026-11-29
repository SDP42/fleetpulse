import { HeartHandshake, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { MapView, type Point } from '../MapView'
import { Shell } from '../Shell'
import { ist, usePoll } from '../api'
import './safety.css'

const KIND: Record<string, string> = { harsh_brake: 'Harsh brake', harsh_accel: 'Harsh acceleration', overspeed: 'Over speed' }

export default function Safety() {
  const { data } = usePoll<any>('/api/safety/overview', 5000, ['input'])
  const { data: city } = usePoll<any>('/api/city/live', 60000)
  const [sel, setSel] = useState<string | null>(null)
  const drivers: any[] = data?.drivers ?? []
  const cur = drivers.find((d) => d.vehicle_id === sel) ?? drivers[0]
  const points: Point[] = useMemo(() => (data?.points ?? []).filter((p: any) => p.lat != null).map((p: any, i: number) => ({
    id: `${p.event_id}-${i}`, lat: p.lat, lon: p.lon, kind: 'issue' as const,
    tone: p.context_discount >= 0.4 ? 'monitor' : p.severity >= 0.6 ? 'urgent' : 'high',
    label: `${p.vehicle_id} · ${KIND[p.kind] ?? p.kind} (${Math.round(p.severity * 100)}%) — ${p.context.join(', ')}`,
  })), [data?.events])
  const credit = drivers.reduce((s, d) => s + (d.context_credit ?? 0), 0)
  const wx = city?.weather ?? {}, aqi = city?.air?.us_aqi
  const heat = (wx.apparent_c ?? 0) >= 36 || (aqi ?? 0) >= 150

  return (
    <Shell theme="ops" title="Safety">
      <div className="sf">
        <aside className="sf-rail">
          <header>
            <h1>Driving safety</h1>
            <p className="muted"><b className="mono">{data?.events ?? 0}</b> events from <b className="mono">{data?.vehicles_with_events ?? 0}</b> vans · <b className="mono tone-routine">+{credit}</b> points credited back for city conditions</p>
          </header>
          {heat && (
            <div className="sf-welfare"><HeartHandshake size={18} /><div><b>Driver welfare watch</b><small>Live: feels {wx.apparent_c}°C, US AQI {aqi}. Hydration and shaded breaks every hour; masks on.</small></div></div>
          )}
          <table className="tbl sf-tbl">
            <thead><tr><th>Vehicle</th><th className="num">Events</th><th className="num">Raw</th><th className="num">Fair</th><th>Context</th></tr></thead>
            <tbody>
              {drivers.map((d) => (
                <tr key={d.vehicle_id} className={cur?.vehicle_id === d.vehicle_id ? 'on' : ''} onClick={() => setSel(d.vehicle_id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(d.vehicle_id)}>
                  <td className="mono"><b>{d.vehicle_id}</b></td>
                  <td className="num mono">{d.events}</td>
                  <td className="num mono muted">{d.raw_score}</td>
                  <td className={`num mono ${d.fair_score < 70 ? 'tone-urgent' : d.fair_score < 85 ? 'tone-high' : 'tone-routine'}`}>{d.fair_score}</td>
                  <td><span className="sf-credit"><i style={{ width: `${Math.min(100, (d.context_credit ?? 0) * 4)}%` }} /></span><small className="mono">+{d.context_credit ?? 0}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
          {data && !drivers.length && <div className="empty"><ShieldCheck size={20} /><br />No harsh events in this run yet. Events appear as vans hit jams and wet roads.</div>}
          <p className="muted sf-note">{data?.principle}</p>
        </aside>

        <section className="sf-map">
          <MapView theme="dark" points={points} zoom={10.8} />
          <div className="ct-legend"><span><i className="pin urgent" />severe, no excuse</span><span><i className="pin high" />moderate</span><span><i className="pin monitor" />explained by traffic or rain</span></div>
        </section>

        <aside className="sf-side">
          {cur ? <>
            <header><h2 className="mono">{cur.vehicle_id}</h2><span className={`chip ${cur.fair_score < 70 ? 'crit' : cur.fair_score < 85 ? 'warn' : 'live'}`}>fair score {cur.fair_score}</span>{(cur.justified_by_vision ?? 0) > 0 && <span className="chip live">{cur.justified_by_vision} justified by dashcam</span>}</header>
            <div className="sf-coach"><TriangleAlert size={16} /><p>{cur.coaching_note}</p></div>
            <div className="sec">Each event, with the context the stream knew</div>
            <ol className="sf-events">
              {(cur.details ?? []).map((e: any) => (
                <li key={e.event_id}>
                  <div className="sf-ev-h"><b>{KIND[e.kind] ?? e.kind}</b><span className="mono muted">{ist(e.time)}</span><span className="mono">{Math.round(e.severity * 100)}%</span></div>
                  <small>{e.segment_id} · {e.context.join(' · ')}</small>
                  <div className="sf-disc"><span>context discount</span><span className="meter"><i style={{ width: `${e.context_discount * 125}%` }} /></span><span className="mono">{Math.round(e.context_discount * 100)}%</span></div>
                </li>
              ))}
            </ol>
            <p className="muted sf-note">{cur.use}</p>
          </> : <div className="empty">Select a vehicle.</div>}
        </aside>
      </div>
    </Shell>
  )
}
