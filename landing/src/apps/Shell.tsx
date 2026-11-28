import { Activity, BarChart3, Crosshair, Battery, Building2, Gauge, LayoutGrid, MapPinned, Navigation, ShieldAlert, Truck, Warehouse } from 'lucide-react'
import type { ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Assistant } from './Assistant'
import { useLive, usePoll } from './api'
import './theme.css'

export const PERSONAS = [
  { to: '/command', label: 'Command', icon: Crosshair, who: 'Operations supervisor', job: 'Every open issue across every domain in one inbox, with the action that resolves it.' },
  { to: '/ops', label: 'Dispatch', icon: Activity, who: 'Dispatcher', job: 'See which delivery will miss its promise and approve a fix.' },
  { to: '/driver', label: 'Driver', icon: Navigation, who: 'Driver', job: 'Next stop, live route, navigation hand-off, handoffs and reports.' },
  { to: '/track', label: 'Customer', icon: MapPinned, who: 'End customer', job: 'Honest arrival window, live van position, reschedule.' },
  { to: '/fleet', label: 'Fleet', icon: Truck, who: 'Maintenance manager', job: 'Vehicle health, anomalies and time-to-failure.' },
  { to: '/yard', label: 'Yard', icon: Warehouse, who: 'Bay coordinator', job: 'Loading-bay schedule and safe holds.' },
  { to: '/energy', label: 'Energy', icon: Battery, who: 'Charging planner', job: 'Battery at arrival, chargers, overnight plan.' },
  { to: '/safety', label: 'Safety', icon: ShieldAlert, who: 'Safety reviewer', job: 'Driving events with context and fair scores.' },
  { to: '/city', label: 'City', icon: Building2, who: 'City control room', job: 'Live weather, air quality, tides and crowd-sensed floods.' },
  { to: '/insights', label: 'Insights', icon: BarChart3, who: 'Operations lead', job: 'BI: on-time rate, causes, automation, pipeline health.' },
] as const

export function Shell({ theme, children, title }: { theme: 'ops' | 'field'; children: ReactNode; title?: string }) {
  const live = useLive()
  const loc = useLocation()
  const role = ({ '/command': 'supervisor', '/ops': 'dispatcher', '/driver': 'driver', '/track': 'customer', '/fleet': 'fleet', '/energy': 'energy', '/safety': 'safety', '/city': 'city', '/yard': 'yard', '/insights': 'insights' } as Record<string, string>)['/' + loc.pathname.split('/')[1]]
  const { data: health } = usePoll<any>('/api/health', 4000)
  const stale = live.connected && live.lastAt && Date.now() - live.lastAt > 8000
  const kafka = health?.kafka
  return (
    <div className={`fp t-${theme}`}>
      <header className="fp-top">
        <NavLink to="/hub" className="fp-brand" aria-label="FleetPulse apps">
          <svg viewBox="0 0 40 40" width="22" height="22" aria-hidden><path d="M5 29l12-18h7L12 29zm13 0l12-18h7L25 29z" fill="currentColor" style={{ color: 'var(--live)' }} /></svg>
          <span>FleetPulse{title ? <span style={{ color: 'var(--muted)', fontWeight: 500 }}> · {title}</span> : null}</span>
        </NavLink>
        <nav className="fp-nav" aria-label="Persona apps">
          <NavLink to="/hub" end><LayoutGrid size={15} />Apps</NavLink>
          {PERSONAS.map((p) => (
            <NavLink key={p.to} to={p.to}><p.icon size={15} />{p.label}</NavLink>
          ))}
        </nav>
        <span className="fp-live" title={kafka ? `Kafka prefix ${kafka.prefix}: ${kafka.produced} produced, ${kafka.consumed} consumed` : 'Local pipeline'}>
          <Gauge size={14} />
          {kafka ? (kafka.fallback ? <span className="chip warn" title="No Condense output for 8 s — showing the identical local processor until Kafka delivers again">Kafka · local failover</span> : <span className="chip live">Condense Kafka</span>) : <span className="chip">Local</span>}
          <span className={`fp-dot ${live.connected ? (stale ? 'stale' : 'on') : 'off'}`} />
          <span className="mono">{health?.sim?.clock_ist ?? '—'}</span>
        </span>
      </header>
      {children}
      {role && <Assistant key={role} role={role} />}
    </div>
  )
}
