import { Mic, Activity, AlertOctagon, ArrowUpRight, Battery, Bell, Building2, CheckCheck, Clock3, Cpu, Database, HeartPulse, Keyboard, Megaphone, Radio, ShieldAlert, Sparkles, Truck, Wind } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapView, type Line, type Point, type Van } from '../MapView'
import { useTwinData } from '../twin/data'
import { TwinLegend } from '../twin/TwinLegend'
import { Shell } from '../Shell'
import { ImpactStrip } from '../ImpactStrip'
import { ist, useLive, usePoll } from '../api'
import { runAct, Spark, useHistory, useToast, type Act } from '../ui'
import { CaseThread } from '../CaseThread'
import { Automation, DemoBar, Dispatch, Pipeline, Trips, Windows } from './command/views'
import { useSearchParams } from 'react-router-dom'
import './command.css'

const DOMAINS: Record<string, { label: string; icon: any }> = {
  delivery: { label: 'Delivery', icon: Truck }, automation: { label: 'Automation', icon: Cpu }, health: { label: 'Vehicle health', icon: HeartPulse },
  energy: { label: 'Energy', icon: Battery }, city: { label: 'City', icon: Building2 }, safety: { label: 'Welfare & safety', icon: ShieldAlert },
  data: { label: 'Data trust', icon: Database }, field: { label: 'Field reports', icon: Mic },
}
const SEV_LABEL: Record<string, string> = { urgent: 'Urgent', high: 'High', monitor: 'Watch', info: 'FYI' }

function age(iso?: string | null, clockIso?: string) {
  if (!iso) return ''
  const ms = (clockIso ? new Date(clockIso).getTime() : Date.now()) - new Date(iso.endsWith('Z') || iso.includes('+') ? iso : iso + 'Z').getTime()
  const m = Math.max(0, Math.round(ms / 60000))
  return m < 1 ? 'now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`
}

const TABS = [['map', 'Live map'], ['exceptions', 'Exceptions'], ['trips', 'Trips'], ['windows', 'Service windows'], ['dispatch', 'Dispatch'], ['automation', 'Automation'], ['pipeline', 'Live pipeline']] as const
// Four groups (UI-UX-SPEC §5.3): one decision per row; sub-views appear only inside the active group.
const GROUPS: { id: string; label: string; views: string[] }[] = [
  { id: 'live', label: 'Live', views: ['map', 'exceptions'] },
  { id: 'plans', label: 'Plans', views: ['trips', 'windows', 'dispatch'] },
  { id: 'automation', label: 'Automation', views: ['automation'] },
  { id: 'pipeline', label: 'Pipeline', views: ['pipeline'] },
]
const LABEL = Object.fromEntries(TABS) as Record<string, string>

export default function Command() {
  const { data, error } = usePoll<any>('/api/command/issues', 2500, ['alert', 'automation', 'trip', 'command', 'broadcast'])
  const { data: live } = usePoll<any>('/api/geo/live', 2000)
  const { data: world } = usePoll<any>('/api/geo/world', 600000)
  const { data: health } = usePoll<any>('/api/health', 2000)
  const { data: wx } = usePoll<any>('/api/geo/weather', 300000)
  const stream = useLive()
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 3000, ['trip', 'alert'])
  const tw = useTwinData(fleet, live)
  const [params, setParams] = useSearchParams()
  const tab = params.get('view') ?? 'map'
  const { toast, node } = useToast()
  const [view, setView] = useState<'open' | 'handled' | 'all'>('open')
  const [dom, setDom] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const items: any[] = data?.items ?? []
  const shown = items.filter((i) => (view === 'all' || (view === 'open' ? !i.handled : !!i.handled)) && (!dom || i.domain === dom))
  const cur = shown.find((i) => i.id === sel) ?? shown[0]
  const produced = useHistory(health?.kafka?.produced)
  const rate = produced.slice(1).map((v, i) => Math.max(0, v - produced[i]))
  const urgentOpen = items.filter((i) => !i.handled && i.severity === 'urgent').length

  const act = useCallback(async (a: Act, i: any) => {
    if (a.confirm && !window.confirm(a.confirm)) return
    setBusy(a.label)
    try {
      const r: any = await runAct(a)
      if (a.method === 'GET') {
        const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' })
        window.open(URL.createObjectURL(blob), '_blank')
        toast(`${a.label}: opened`)
      } else toast(`${a.label} → done. Published to workflow.v1`)
      if (a.primary && !a.path.startsWith('/api/command')) await runAct({ label: 'ack', method: 'POST', path: `/api/command/issues/${i.id}`, body: { state: 'ack', note: `resolved via: ${a.label}` } })
    } catch (e: any) {
      toast(e.status === 409 ? 'Evidence changed since you looked. The issue refreshed — check it again.' : `Not applied (${e.status ?? 'network'})`)
    } finally { setBusy(null) }
  }, [toast])

  // keyboard: j/k move, enter = primary action, a = acknowledge, e = escalate
  useEffect(() => {
    const on = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement)?.closest('input,textarea')) return
      const idx = shown.findIndex((i) => i.id === cur?.id)
      if (ev.key === 'j' || ev.key === 'ArrowDown') { setSel(shown[Math.min(shown.length - 1, idx + 1)]?.id ?? null); ev.preventDefault() }
      if (ev.key === 'k' || ev.key === 'ArrowUp') { setSel(shown[Math.max(0, idx - 1)]?.id ?? null); ev.preventDefault() }
      if (!cur) return
      const find = (p: (a: Act) => boolean) => cur.actions.find(p)
      if (ev.key === 'Enter') { const a = find((a: Act) => !!a.primary); if (a) act(a, cur) }
      if (ev.key === 'a') act(find((a: Act) => a.body?.state === 'ack'), cur)
      if (ev.key === 'e') act(find((a: Act) => a.body?.state === 'escalated'), cur)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [shown, cur, act])

  const vans: Van[] = (live?.vehicles ?? []).map((v: any) => {
    const worst = items.find((i) => !i.handled && i.vehicle_id === v.vehicle_id)
    return { ...v, tone: worst ? (worst.severity === 'urgent' ? 'urgent' : worst.severity === 'high' ? 'high' : '') : '' }
  })
  const points: Point[] = useMemo(() => items.filter((i) => i.lat != null && !i.vehicle_id && !i.handled).map((i) => ({
    id: i.id, lat: i.lat, lon: i.lon, kind: 'issue' as const, tone: `${i.severity} ${cur?.id === i.id ? 'sel' : ''}`, label: i.title, onClick: () => setSel(i.id),
  })), [JSON.stringify(items.map((i) => [i.id, i.handled, i.severity])), cur?.id])
  const lines: Line[] = useMemo(() => Object.entries<any>(world?.routes ?? {}).map(([vid, r]) => ({
    id: `plan-${vid}`, coords: r.coords.map((c: number[]) => [c[1], c[0]]), color: cur?.vehicle_id === vid ? '#e05ad6' : '#2e363e', width: cur?.vehicle_id === vid ? 5 : 3,
  })), [world, cur?.vehicle_id])
  const focus = cur?.lat != null ? ([[cur.lon - 0.02, cur.lat - 0.015], [cur.lon + 0.02, cur.lat + 0.015]] as [number, number][]) : null
  const first = items.find((i) => !i.handled && i.severity !== 'info')

  return (
    <Shell theme="ops" title="Command">
      <div className={`cmd v-${tab}`}>
        <section className="cmd-bar" aria-label="Situation">
          <div className="cmd-pulse">
            <span className={`cmd-orb ${urgentOpen ? 'crit' : data?.open ? 'warn' : 'ok'}`} aria-hidden />
            <div><b>{data?.open ?? '—'}</b><small>open issues · {urgentOpen} urgent</small></div>
          </div>
          <div className="cmd-doms" role="toolbar" aria-label="Filter by domain">
            <button className={!dom ? 'on' : ''} onClick={() => setDom(null)}>All</button>
            {Object.entries(DOMAINS).map(([k, d]) => (
              <button key={k} className={dom === k ? 'on' : ''} onClick={() => setDom(dom === k ? null : k)} disabled={!data?.by_domain?.[k] && dom !== k}>
                <d.icon size={14} />{d.label}<span className="mono">{data?.by_domain?.[k] ?? 0}</span>
              </button>
            ))}
          </div>
          <div className="cmd-kafka" title="Records/2s produced to Condense Kafka by this app">
            <Radio size={14} /><div><small>Kafka records / 2 s</small><Spark data={rate.length ? rate : [0, 0]} w={110} h={26} /></div>
            <b className="mono">{health?.kafka ? `${health.kafka.produced.toLocaleString()} → ${health.kafka.consumed.toLocaleString()}` : 'local'}</b>
          </div>
          <div className="cmd-wx">
            <Wind size={14} />
            <span>{wx?.temperature_c != null ? `${Math.round(wx.temperature_c)}°C` : '—'}</span>
            <span className="muted">feels {wx?.apparent_c != null ? Math.round(wx.apparent_c) : '—'}°</span>
            <span className="muted">{wx?.rain_mm_h ? `${wx.rain_mm_h} mm/h` : 'dry'}</span>
          </div>
        </section>

        <nav className="cmd-tabs" aria-label="Command views">
          <div className="cmd-tablist" role="tablist">
            {GROUPS.map((g) => {
              const on = g.views.includes(tab)
              return <button key={g.id} role="tab" aria-selected={on} className={on ? 'on' : ''} onClick={() => !on && setParams(g.views[0] === 'map' ? {} : { view: g.views[0] })}>{g.label}{g.id === 'live' && data?.open ? <span className="mono">{data.open}</span> : null}</button>
            })}
          </div>
          {(() => {
            const g = GROUPS.find((x) => x.views.includes(tab))
            return g && g.views.length > 1 ? (
              <div className="seg cmd-sub" role="tablist" aria-label={`${g.label} views`}>
                {g.views.map((v) => <button key={v} role="tab" aria-selected={tab === v} className={tab === v ? 'on' : ''} onClick={() => setParams(v === 'map' ? {} : { view: v })}>{LABEL[v]}</button>)}
              </div>
            ) : null
          })()}
          <DemoBar health={health} toast={toast} />
          
        </nav>

        {tab === 'map' || tab === 'exceptions' ? <>
        <aside className="cmd-inbox" aria-label="Issue inbox">
          <div className="cmd-inbox-h">
            <div className="seg" role="tablist">
              {(['open', 'handled', 'all'] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}
            </div>
            <span className="muted cmd-keys"><Keyboard size={13} /> j k ↵ a e</span>
          </div>
          {first && view === 'open' && (
            <button className="cmd-first" onClick={() => setSel(first.id)}>
              <Sparkles size={15} /><div><small>Do this first</small><b>{first.title}</b></div>
            </button>
          )}
          {error && <div className="empty">Can’t reach the backend ({error}). Retrying…</div>}
          {!data && !error && [0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 64, marginBottom: 8 }} />)}
          {data && !shown.length && <div className="empty"><CheckCheck size={20} /><br />Nothing {view === 'handled' ? 'handled yet' : 'open'} here. The stream is watching.</div>}
          <ol className="cmd-list">
            {shown.map((i) => {
              const D = DOMAINS[i.domain] ?? DOMAINS.data
              return (
                <li key={i.id}>
                  <button className={`cmd-item s-${i.severity} ${cur?.id === i.id ? 'on' : ''} ${i.handled ? 'done' : ''}`} onClick={() => setSel(i.id)}>
                    <span className="cmd-ico"><D.icon size={16} /></span>
                    <span className="cmd-txt"><b>{i.title}</b><small>{i.detail}</small></span>
                    <span className="cmd-meta"><span className={`chip ${i.severity === 'urgent' ? 'crit' : i.severity === 'high' ? 'warn' : ''}`}>{i.handled ? i.handled.state : SEV_LABEL[i.severity]}</span><small>{age(i.opened_at, health?.sim?.clock_utc)}</small></span>
                  </button>
                </li>
              )
            })}
          </ol>
        </aside>

        <div className="cmd-map">
          <MapView theme="dark" vans={vans} lines={lines} points={points} selected={cur?.vehicle_id} onSelect={(vid) => { const i = shown.find((x) => x.vehicle_id === vid); if (i) setSel(i.id) }} fit={focus} pitch={40} twin={tw.twin} />
          <TwinLegend layers={tw.layers} onChange={tw.setLayers} />
          <div className="cmd-legend"><span><i className="pin urgent" />urgent</span><span><i className="pin high" />high</span><span><i className="pin monitor" />watch</span></div>
        </div>

        <section className="cmd-detail" aria-label="Selected issue">
          {!cur ? <div className="empty">Select an issue to see its evidence and the actions that resolve it.</div> : (
            <>
              <div className="cmd-d-h">
                <span className={`chip ${cur.severity === 'urgent' ? 'crit' : cur.severity === 'high' ? 'warn' : ''}`}><AlertOctagon size={12} />{SEV_LABEL[cur.severity]}</span>
                <span className="chip">{DOMAINS[cur.domain]?.label}</span>
                {cur.trip_id && <span className="chip mono">{cur.trip_id}</span>}
                {cur.vehicle_id && <span className="chip mono">{cur.vehicle_id}</span>}
              </div>
              <h2>{cur.title}</h2>
              <p className="muted">{cur.detail}</p>
              <div className="sec">Evidence</div>
              <ul className="cmd-why">{cur.why.map((w: string, k: number) => <li key={k}>{w}</li>)}</ul>
              <div className="cmd-src"><Database size={13} /> from <span className="mono">{cur.source}</span>{cur.opened_at && <> · since {ist(cur.opened_at.endsWith('Z') || cur.opened_at.includes('+') ? cur.opened_at : cur.opened_at + 'Z')}</>}</div>
              <div className="sec">Resolve</div>
              <div className="cmd-acts">
                {cur.actions.map((a: Act) => (
                  <button key={a.label} className={`btn ${a.primary ? 'primary' : ''}`} disabled={!!busy} onClick={() => act(a, cur)}>
                    {a.body?.state === 'escalated' ? <Bell size={15} /> : a.body?.state === 'snoozed' ? <Clock3 size={15} /> : a.path.includes('broadcast') ? <Megaphone size={15} /> : a.body?.state === 'ack' ? <CheckCheck size={15} /> : <Activity size={15} />}
                    {busy === a.label ? 'Working…' : a.label}
                  </button>
                ))}
                {cur.handled && <button className="btn" onClick={() => act({ label: 'Reopen', method: 'POST', path: `/api/command/issues/${cur.id}`, body: { state: 'reopen' } }, cur)}>Reopen</button>}
              </div>
              {cur.trip_id && <><div className="sec">Case thread · everyone sees this</div><CaseThread tripId={cur.trip_id} viewer="supervisor" compact limit={6} /></>}
              <Link className="cmd-open" to={cur.persona}>Open in the {cur.persona.slice(1)} app <ArrowUpRight size={14} /></Link>
            </>
          )}
          <div className="sec">Live pipeline</div>
          <ol className="cmd-feed">
            {stream.feed.slice(0, 14).map((m, k) => (
              <li key={k}><span className={`fp-dot ${m.type === 'alert' ? 'off' : m.type === 'command' || m.type === 'broadcast' ? 'stale' : 'on'}`} /><span className="mono">{m.type}</span><span className="muted">{m.data?.event_type ?? m.data?.summary ?? m.data?.reason ?? m.data?.trip_id ?? ''}</span></li>
            ))}
            {!stream.feed.length && <li className="muted">Waiting for the first event…</li>}
          </ol>
        </section>
        </> : <div className="cmd-view">
          <ImpactStrip compact />
          {tab === 'trips' && <Trips fleet={fleet} toast={toast} />}
          {tab === 'windows' && <Windows fleet={fleet} world={world} />}
          {tab === 'dispatch' && <Dispatch toast={toast} />}
          {tab === 'automation' && <Automation toast={toast} />}
          {tab === 'pipeline' && <Pipeline health={health} />}
        </div>}
      </div>
      
      {node}
    </Shell>
  )
}
