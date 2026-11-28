import { ArrowRight, Radio } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Shell, PERSONAS } from '../Shell'
import { ist, usePoll } from '../api'
import './hub.css'

export default function Hub() {
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 3000, ['trip'])
  const { data: health } = usePoll<any>('/api/health', 4000)
  const top = fleet?.trips?.[0]
  const k = health?.kafka
  return (
    <Shell theme="ops" title="Apps">
      <main className="hub">
        <section className="hub-head">
          <h1>One live stream, an app for everyone who touches a delivery.</h1>
          <p>Every screen below reads the same Condense pipeline: GPS, vehicle health, battery, roads, loading bays, chargers and weather, fused into one decision per delivery.</p>
          <div className="hub-status">
            <span className="chip live"><Radio size={12} /> {k ? `Condense Kafka · ${k.prefix}* · ${k.consumed} records in` : 'Local pipeline'}</span>
            {top && <span className="chip warn">Highest risk now: {top.delivery_id} · ETA {ist(top.eta)} · R {Math.round(top.risk.R)}</span>}
          </div>
        </section>
        <section className="hub-grid" aria-label="Persona apps">
          {PERSONAS.map((p) => (
            <Link key={p.to} to={p.to} className="hub-card">
              <span className="hub-ic"><p.icon size={20} /></span>
              <span className="hub-who">{p.who}</span>
              <b>{p.label}</b>
              <span className="hub-job">{p.job}</span>
              <span className="hub-go">Open <ArrowRight size={14} /></span>
            </Link>
          ))}
        </section>
      </main>
    </Shell>
  )
}
