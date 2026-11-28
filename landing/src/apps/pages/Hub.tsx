import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PERSONAS, Shell } from '../Shell'
import { usePoll } from '../api'
import './hub.css'

const GROUPS: [string, string, string[]][] = [
  ['Run the operation', 'Supervisors, dispatchers and planners at the hub', ['/command', '/ops', '/yard', '/energy', '/fleet']],
  ['In the field', 'The driver in the van and the customer at the door', ['/driver', '/track']],
  ['Oversight', 'Safety, the city and the people who report on all of it', ['/safety', '/city', '/insights']],
]

export default function Hub() {
  const { data: issues } = usePoll<any>('/api/command/issues', 5000)
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 5000)
  const { data: health } = usePoll<any>('/api/health', 5000)
  const { data: city } = usePoll<any>('/api/city/live', 60000)
  const trips: any[] = fleet?.trips ?? []
  const late = trips.filter((t) => t.lateness_min > 0).length
  const evs = (fleet?.vehicles ?? []).filter((v: any) => v.type === 'ev')
  const lowEv = evs.filter((v: any) => (v.soc_pct ?? 100) < 25).length
  const LIVE: Record<string, string> = {
    '/command': issues ? `${issues.open} open · ${issues.urgent} urgent` : '…',
    '/ops': fleet ? `${trips.length} deliveries · ${late} running late` : '…',
    '/yard': fleet ? `${Object.keys(fleet.zones ?? {}).length} bays live` : '…',
    '/energy': fleet ? `${evs.length} EVs · ${lowEv} below 25%` : '…',
    '/fleet': fleet ? `${fleet.vehicles.length} vans monitored` : '…',
    '/driver': 'voice reports · navigation hand-off',
    '/track': 'signed links · reschedule',
    '/safety': 'context-fair driving scores',
    '/city': city?.weather?.temperature_c != null ? `${Math.round(city.weather.temperature_c)}°C · AQI ${city.air?.us_aqi ?? '—'}` : 'live weather · news',
    '/insights': health?.kafka ? `${health.kafka.produced.toLocaleString()} records through Kafka` : 'BI for the run',
  }
  return (
    <Shell theme="ops" title="Apps">
      <div className="hb">
        <header className="hb-head">
          <h1>One live stream. An app for everyone who touches a delivery.</h1>
          <p>Every screen reads the same Condense pipeline — GPS, vehicle health, battery, roads, loading bays, chargers and live weather — fused into one decision per delivery. A decision made in one app shows up in the others.</p>
        </header>
        {GROUPS.map(([g, sub, paths]) => (
          <section key={g} className="hb-group" aria-labelledby={`g-${g}`}>
            <div className="hb-group-h"><h2 id={`g-${g}`}>{g}</h2><p>{sub}</p></div>
            <ol className="hb-list">
              {paths.map((p) => {
                const x = PERSONAS.find((q) => q.to === p)!
                return (
                  <li key={p}>
                    <Link to={p} className="hb-row">
                      <span className="hb-ico"><x.icon size={20} /></span>
                      <span className="hb-name"><b>{x.label}</b><small>{x.who}</small></span>
                      <span className="hb-job">{x.job}</span>
                      <span className="hb-live mono">{LIVE[p]}</span>
                      <ArrowRight size={16} className="hb-go" />
                    </Link>
                  </li>
                )
              })}
            </ol>
          </section>
        ))}
      </div>
    </Shell>
  )
}
