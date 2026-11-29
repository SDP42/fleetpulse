import { Users, ChevronDown, Activity, Fingerprint, Network, ShieldCheck, BarChart3, Crosshair, Battery, Building2, LayoutGrid, MapPinned, Navigation, ScanLine, Theater, ShieldAlert, Truck, Warehouse, Zap } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Assistant } from './Assistant'
import { onLive, useLive, usePoll } from './api'
import { pushToast, ToastStack } from './kit'
import { CommandPalette } from './kit/CommandPalette'
import './theme.css'
import './cockpit-apps.css'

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
  { to: '/exchange', label: 'Charge Exchange', icon: Zap, who: 'Energy desk', job: 'Low-reserve EVs bid for ports; the book clears by need, measured against first-come-first-served.' },
  { to: '/warroom', label: 'War Room', icon: Users, who: 'Supervisor', job: 'Five role agents debate one delivery from live evidence; a human approves.' },
  { to: '/insights', label: 'Insights', icon: BarChart3, who: 'Operations lead', job: 'BI: on-time rate, causes, automation, pipeline health.' },
  { to: '/theatre', label: 'Theatre', icon: Theater, who: 'Ecosystem', job: 'One stream, a whole city: every partner reacting live.' },
  { to: '/xray', label: 'X-Ray', icon: ScanLine, who: 'Pipeline', job: 'Every record through the Condense transform, stage by stage, live.' },
  { to: '/flow', label: 'Pipeline', icon: Network, who: 'Stream topology', job: 'Every source, topic, Condense transform and consumer group, live.' },
  { to: '/quality', label: 'Quality', icon: ShieldCheck, who: 'Data quality', job: 'Dead-letter scorecards and schema-drift alerts from a Condense transform.' },
  { to: '/notary', label: 'Notary', icon: Fingerprint, who: 'Tamper evidence', job: 'Merkle-sealed, chained checkpoints over every decision record.' },
] as const

const GROUPS: [string, string[]][] = [
  ['Run the operation', ['/command', '/ops', '/yard', '/energy', '/exchange', '/fleet']],
  ['In the field', ['/driver', '/track']],
  ['Oversight', ['/safety', '/city', '/insights', '/warroom']],
  ['Stream', ['/flow', '/xray', '/quality', '/notary', '/theatre']],
]

function Switcher({ current }: { current?: (typeof PERSONAS)[number] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', off)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc) }
  }, [open])
  const Icon = current?.icon ?? LayoutGrid
  return (
    <div className="fp-sw" ref={ref}>
      <button className="fp-sw-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
        <Icon size={16} /><span><b>{current?.label ?? 'Apps'}</b><small>{current?.who ?? 'Choose a persona'}</small></span><ChevronDown size={15} />
      </button>
      {open && (
        <div className="fp-sw-menu" role="menu">
          {GROUPS.map(([g, paths]) => (
            <div key={g} className="fp-sw-group">
              <small>{g}</small>
              {paths.map((p) => {
                const x = PERSONAS.find((q) => q.to === p)!
                return (
                  <NavLink key={p} to={p} role="menuitem" onClick={() => setOpen(false)} className={current?.to === p ? 'on' : ''}>
                    <x.icon size={17} /><span><b>{x.label}</b><small>{x.job}</small></span>
                  </NavLink>
                )
              })}
            </div>
          ))}
          <NavLink to="/hub" className="fp-sw-all" onClick={() => setOpen(false)}><LayoutGrid size={15} />All apps</NavLink>
        </div>
      )}
    </div>
  )
}

export function Shell({ theme, children, title }: { theme: 'ops' | 'field'; children: ReactNode; title?: string }) {
  const live = useLive()
  const loc = useLocation()
  const path = '/' + loc.pathname.split('/')[1]
  const current = PERSONAS.find((p) => p.to === path)
  const role = ({ '/hub': 'supervisor', '/command': 'supervisor', '/ops': 'dispatcher', '/driver': 'driver', '/track': 'customer', '/fleet': 'fleet', '/energy': 'energy', '/safety': 'safety', '/city': 'city', '/yard': 'yard', '/insights': 'insights', '/warroom': 'supervisor', '/exchange': 'energy', '/flow': 'pipeline', '/quality': 'pipeline', '/notary': 'pipeline', '/xray': 'pipeline', '/theatre': 'pipeline' } as Record<string, string>)[path]
  const { data: health } = usePoll<any>('/api/health', 4000)
  useEffect(() => {
    let last = 0
    return onLive((m) => {
      if (theme !== 'ops' || m.type !== 'change' || Date.now() - last < 4000) return
      const d = m.data, dr = (d.risk_to ?? 0) - (d.risk_from ?? 0)
      if (Math.abs(dr) < 8) return
      last = Date.now()
      const top = d.contributions?.[0]
      pushToast(`Recomputed ${d.trip_id}: ${dr > 0 ? '+' : ''}${Math.round(dr)} pts${top ? ` · ${top.name.toLowerCase()}` : ''}`, dr > 0 ? 'var(--warn)' : 'var(--live)')
    })
  }, [])
  const stale = live.connected && live.lastAt && Date.now() - live.lastAt > 8000
  return (
    <div className={`fp t-${theme}`}>
      <header className="fp-top">
        <NavLink to="/hub" className="fp-brand" aria-label="FleetPulse home">
          <svg viewBox="0 0 40 40" width="22" height="22" aria-hidden><path d="M5 29l12-18h7L12 29zm13 0l12-18h7L25 29z" fill="currentColor" style={{ color: 'var(--live)' }} /></svg>
          <span>FleetPulse</span>
        </NavLink>
        <span className="fp-sep" aria-hidden />
        <Switcher current={current} />
        {title && current?.label !== title && <span className="fp-title">{title}</span>}
        <button className="fp-k" onClick={() => window.dispatchEvent(new Event('fp:palette'))} aria-label="Open command palette (Command K)"><span>Jump to…</span><kbd>⌘K</kbd></button>
        {role && <Assistant key={role} role={role} />}
        <span className="fp-live">
          <PipePill p={health?.pipeline} />
          <span className={`fp-dot ${live.connected ? (stale ? 'stale' : 'on') : 'off'}`} aria-label={live.connected ? 'live' : 'offline'} />
          <span className="mono">{health?.sim?.clock_ist ?? '—'}</span>
        </span>
      </header>
      {children}
      {theme === 'ops' && <ToastStack />}
      <CommandPalette />
    </div>
  )
}

/** Honest pipeline status from /api/health → pipeline (backend/app/pipeline_status.py). Click opens X-Ray. */
function PipePill({ p }: { p?: any }) {
  if (!p) return <span className="chip pipe-pill local"><i />…</span>
  const tip = [p.label, p.reason, p.runtime && `transform runtime: ${p.runtime}`, p.processor_lag != null && `transform lag: ${p.processor_lag.toLocaleString()}`,
    p.prefix && `topics ${p.prefix}*`].filter(Boolean).join('\n')
  return (
    <NavLink to="/xray" className={`chip pipe-pill ${p.state}`} title={tip} aria-label={`${p.label}. ${p.reason}`}>
      <i aria-hidden />{p.label}
    </NavLink>
  )
}
