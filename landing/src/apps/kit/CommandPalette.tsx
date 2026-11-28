// ⌘K / Ctrl+K — jump to any app, partner clone, experience, delivery or van; fire a Scenario Lab trigger.
import { CornerDownLeft, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { get, post } from '../api'
import { pushToast } from './index'

type Cmd = { id: string; label: string; hint: string; group: string; run: () => void }

const APPS: [string, string, string][] = [
  ['/hub', 'City at a glance', 'all apps'], ['/command', 'Command', 'every open issue'], ['/ops', 'Dispatch', 'deliveries by risk'],
  ['/driver', 'Driver', 'next stop, navigation'], ['/track', 'Customer tracking', 'honest window'], ['/fleet', 'Fleet', 'vehicle health'],
  ['/yard', 'Yard', 'loading bays'], ['/energy', 'Energy', 'charging'], ['/safety', 'Safety', 'fair scores'], ['/city', 'City', 'weather, floods'],
  ['/insights', 'Insights', 'BI'], ['/theatre', 'Ecosystem Theatre', 'experience'], ['/xray', 'Pipeline X-Ray', 'experience'],
  ['/c/voltgrid', 'VoltGrid', 'charge-point operator clone'], ['/c/servicebay', 'ServiceBay', 'dealer clone'], ['/c/shieldsure', 'ShieldSure', 'insurer clone'],
  ['/c/quickkart', 'QuickKart', 'shipper clone'], ['/c/pulsechat', 'PulseChat', 'customer chat clone'], ['/c/wardroom', 'Ward War-Room', 'city clone'], ['/c/eway', 'eWay Sandbox', 'e-way bill clone'],
]
const LAB: [string, string, any][] = [
  ['EV-07 battery overheats', 'battery_overheat', { target: 'EV-07', value: 62 }], ['Flood at LBS Marg (Kurla)', 'flood', { target: 'HS-KURLA-LBS' }],
  ['Heavy rain 45 mm/h', 'rain', { value: 45 }], ['Station B goes offline', 'charger_offline', { target: 'STN-B' }],
  ['Road closure on SEG-12', 'road_closure', { target: 'SEG-12' }], ['EV-07 brakes hard ×3', 'harsh_braking', { target: 'EV-07' }],
]

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const [fleet, setFleet] = useState<any>(null)
  const nav = useNavigate()
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o) }
      else if (e.key === 'Escape') setOpen(false)
    }
    const ev = () => setOpen(true)
    window.addEventListener('keydown', k)
    window.addEventListener('fp:palette', ev)
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('fp:palette', ev) }
  }, [])
  useEffect(() => {
    if (!open) return
    setQ(''); setI(0)
    setTimeout(() => input.current?.focus(), 0)
    get('/api/runs/current/fleet').then(setFleet).catch(() => {})
  }, [open])

  const cmds: Cmd[] = useMemo(() => {
    const go = (to: string) => () => { nav(to); setOpen(false) }
    const out: Cmd[] = APPS.map(([to, label, hint]) => ({ id: to, label, hint, group: to.startsWith('/c/') ? 'Partner clones' : ['/theatre', '/xray'].includes(to) ? 'Experiences' : 'Apps', run: go(to) }))
    for (const t of fleet?.trips ?? []) out.push({ id: `t-${t.trip_id}`, label: `${t.delivery_id} · ${t.vehicle_id}`, hint: `risk ${Math.round(t.risk.R)}${t.lateness_min > 0 ? ` · +${Math.round(t.lateness_min)} min` : ''}`, group: 'Deliveries', run: go(`/ops?trip=${t.trip_id}`) })
    for (const v of fleet?.vehicles ?? []) out.push({ id: `v-${v.vehicle_id}`, label: v.vehicle_id, hint: `${v.type}${v.soc_pct != null ? ` · ${Math.round(v.soc_pct)} %` : ''}`, group: 'Vans', run: go(`/fleet?v=${v.vehicle_id}`) })
    for (const [label, kind, body] of LAB) out.push({ id: `lab-${kind}`, label: `Trigger: ${label}`, hint: 'Scenario Lab → raw topics → Condense', group: 'Scenario', run: () => {
      post('/api/lab/inject', { kind, ...body }).then(() => pushToast(`Injected: ${label}`)).catch(() => pushToast('Scenario Lab unavailable', 'var(--crit)')); setOpen(false)
    } })
    return out
  }, [fleet, nav])
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (t ? cmds.filter((c) => `${c.label} ${c.hint} ${c.group}`.toLowerCase().includes(t)) : cmds.filter((c) => c.group !== 'Vans')).slice(0, 40)
  }, [q, cmds])
  if (!open) return null
  return (
    <div className="pal-back" onMouseDown={() => setOpen(false)}>
      <div className="pal" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(e) => e.stopPropagation()}>
        <label className="pal-in"><Search size={16} aria-hidden />
          <input ref={input} value={q} placeholder="Jump to an app, delivery, van, partner… or trigger a scenario" aria-label="Search"
            onChange={(e) => { setQ(e.target.value); setI(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(shown.length - 1, x + 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)) }
              else if (e.key === 'Enter') shown[i]?.run()
            }} />
          <kbd>esc</kbd>
        </label>
        <ul className="pal-list" role="listbox">
          {shown.map((c, k) => (
            <li key={c.id} role="option" aria-selected={k === i} className={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={c.run}>
              <span className="pal-g">{c.group}</span><b>{c.label}</b><small>{c.hint}</small>{k === i && <CornerDownLeft size={13} className="pal-enter" />}
            </li>
          ))}
          {!shown.length && <li className="pal-none">Nothing matches “{q}”.</li>}
        </ul>
      </div>
    </div>
  )
}
