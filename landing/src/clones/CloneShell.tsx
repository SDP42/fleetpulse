// Shared skeleton for every sandbox clone (UI-UX-SPEC §5.8): own light brand, SANDBOX ribbon, live inbox from
// the transform's partner.request fan-out, consumer-group footer. Clones are fictional companies.
import { ArrowLeft, FlaskConical, Inbox, Radio } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ist, onLive, post, usePoll } from '../apps/api'
import { pushToast, ToastStack } from '../apps/kit'
import './clones.css'

export type Item = { id: number; subject: string; status: string; via: string; request_event_id: string; payload: any; created_at: string; updated_at: string }
export type Board = { clone: string; brand: string; category: string; items: Item[]; group: string; lag: number | null; received: number; via: Record<string, number>; last_s_ago: number | null; actions: any[]; verbs: string[]; run_id: string }

export const BRANDS: Record<string, { color: string; ink?: string; bg?: string; tagline: string }> = {
  voltgrid: { color: '#16a34a', tagline: 'Charge-point operations' },
  servicebay: { color: '#2563eb', tagline: 'Workshop & service scheduling' },
  shieldsure: { color: '#7c3aed', tagline: 'Claims desk' },
  quickkart: { color: '#ea580c', tagline: 'Merchant SLA console' },
  pulsechat: { color: '#0d9488', tagline: 'Delivery conversations' },
  wardroom: { color: '#facc15', ink: '#0f172a', bg: '#0f172a', tagline: 'Ward control room' },
  eway: { color: '#334155', tagline: 'E-way bill desk' },
}

/** Original geometric marks: no real logos. */
export function Mark({ name, size = 28 }: { name: string; size?: number }) {
  const c = BRANDS[name]?.color ?? '#334155'
  const s = { width: size, height: size }
  const g: Record<string, ReactNode> = {
    voltgrid: <><rect x="2" y="2" width="24" height="24" rx="7" fill={c} /><path d="M15 5l-7 11h5l-1 7 7-11h-5z" fill="#fff" /></>,
    servicebay: <><rect x="2" y="2" width="24" height="24" rx="12" fill={c} /><path d="M8 18h12M10 10h8v8h-8z" stroke="#fff" strokeWidth="2.2" fill="none" /></>,
    shieldsure: <><path d="M14 2l11 4v7c0 7-5 11-11 13C8 24 3 20 3 13V6z" fill={c} /><path d="M9 14l3.5 3.5L19 11" stroke="#fff" strokeWidth="2.4" fill="none" /></>,
    quickkart: <><rect x="2" y="2" width="24" height="24" rx="5" fill={c} /><path d="M7 9h14l-2 8H9zM10 21h0M18 21h0" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" /></>,
    pulsechat: <><path d="M4 6a4 4 0 014-4h12a4 4 0 014 4v10a4 4 0 01-4 4h-7l-6 5v-5a4 4 0 01-3-4z" fill={c} /><path d="M8 11h3l2-4 2 8 2-4h3" stroke="#fff" strokeWidth="1.8" fill="none" /></>,
    wardroom: <><rect x="2" y="2" width="24" height="24" rx="4" fill="#0f172a" /><path d="M6 20l8-13 8 13z" fill={c} /><rect x="13" y="12" width="2" height="4" fill="#0f172a" /></>,
    eway: <><rect x="2" y="2" width="24" height="24" rx="6" fill={c} /><path d="M8 9h12M8 14h12M8 19h7" stroke="#fff" strokeWidth="2.2" /></>,
  }
  return <svg viewBox="0 0 28 28" style={s} aria-hidden>{g[name]}</svg>
}

export const reqId = (s: string) => `${s}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

/** Board data + live refresh + an `act` helper that replies through the stream. */
export function useClone(name: string) {
  const { data, error } = usePoll<Board>(`/api/clones/${name}`, 4000, ['clone'])
  const [flash, setFlash] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => onLive((m) => { if (m.type === 'clone' && m.data?.clone === name && m.data.via !== 'reply') setFlash((f) => f + 1) }), [name])
  async function act(item: Item, verb: string, data: any = {}) {
    setBusy(`${item.subject}:${verb}`)
    try {
      const r: any = await post(`/api/clones/${name}/act`, { request_id: reqId(item.subject), subject: item.subject, verb, data })
      pushToast(`${verb.replace('_', ' ')} sent as ${r.event_type} → Condense`, BRANDS[name]?.color)
    } catch (e: any) {
      pushToast(`Not sent: ${e.body?.detail ?? e.message}`, '#dc2626')
    } finally { setBusy(null) }
  }
  return { board: data, error, flash, busy, act }
}

/** Scenario Lab trigger that makes the transform route a real request to this clone (for demos and empty states). */
export const TRIGGER: Record<string, { kind: string; label: string }> = {
  voltgrid: { kind: 'charger_offline', label: 'Take a station offline' },
  servicebay: { kind: 'battery_overheat', label: 'Overheat a van battery' },
  shieldsure: { kind: 'harsh_braking', label: 'Cause a harsh-braking cluster' },
  quickkart: { kind: 'road_closure', label: 'Close a road on DL-17’s route' },
  pulsechat: { kind: 'road_closure', label: 'Delay a delivery' },
  wardroom: { kind: 'flood', label: 'Flood a hotspot' },
  eway: { kind: 'road_closure', label: 'Delay a consignment' },
}

export type Fact = [label: string, value: ReactNode, tone?: 'ok' | 'warn' | 'bad']

export function CloneShell({ name, nav, board, flash, children, inbox, facts }: {
  name: string; nav: string[]; board: Board | null; flash: number; children: (tab: string) => ReactNode; inbox?: (i: Item) => ReactNode; facts?: Fact[]
}) {
  const [sent, setSent] = useState(false)
  const trig = TRIGGER[name]
  async function trigger() {
    try { await post('/api/lab/inject', { kind: trig.kind }); setSent(true); pushToast(`Scenario sent into the stream — watch the inbox`, BRANDS[name]?.color) }
    catch { pushToast('Scenario Lab unavailable', '#dc2626') }
  }
  const b = BRANDS[name]
  const [tab, setTab] = useState(nav[0])
  const [glow, setGlow] = useState(false)
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } setGlow(true); const t = setTimeout(() => setGlow(false), 650); return () => clearTimeout(t) }, [flash])
  const items = board?.items ?? []
  return (
    <div className={`clone c-${name} ${glow ? 'recv' : ''}`} style={{ ['--brand' as any]: b.color, ['--brand-ink' as any]: b.ink ?? '#fff' }}>
      <header className="cl-top">
        <Link to="/hub" className="cl-back" aria-label="Back to FleetPulse apps"><ArrowLeft size={16} /></Link>
        <Mark name={name} />
        <div className="cl-brand"><b>{board?.brand ?? name}</b><small>{b.tagline}</small></div>
        <span className="cl-ribbon" title="Fictional company. Synthetic data. Modelled on a category, not on any real provider.">SANDBOX · synthetic</span>
        <span className="cl-group" title={`This clone is its own consumer of the transform's partner.request fan-out (workflow.v1). Delivered via: ${Object.entries(board?.via ?? {}).map(([k, v]) => `${k} ×${v}`).join(', ') || '—'}`}>
          <Radio size={13} /> {board?.group ?? '…'}{board?.lag != null ? ` · lag ${board.lag}` : ''}
        </span>
      </header>
      <nav className="cl-tabs" aria-label={`${b.tagline} sections`}>
        {nav.map((n) => <button key={n} className={tab === n ? 'on' : ''} aria-current={tab === n ? 'page' : undefined} onClick={() => setTab(n)}>{n}</button>)}
        <span className="cl-cat">Modelled on {board?.category ?? '…'}</span>
      </nav>
      <div className="cl-body">
        <main className="cl-main" data-tab={tab}>
          {facts && facts.length > 0 && (
            <dl className="cl-facts">{facts.map(([l, v, t]) => <div key={l} className={t ? `t-${t}` : ''}><dt>{l}</dt><dd>{v}</dd></div>)}</dl>
          )}
          {children(tab)}
        </main>
        <aside className="cl-inbox" aria-label="Live inbox from FleetPulse">
          <h2><Inbox size={15} /> From FleetPulse <span className="cl-count">{board?.received ?? 0}</span></h2>
          {!items.length && (
            <div className="cl-wait">
              <p>Nothing routed here yet. The Condense transform decides in stage F which partner hears about which event.</p>
              {trig && <button className="cl-btn pri" onClick={trigger} disabled={sent}><FlaskConical size={14} />{sent ? 'Sent — arriving shortly' : trig.label}</button>}
            </div>
          )}
          <ol>
            {items.slice(0, 30).map((i) => (
              <li key={i.id} className={`st-${i.status.replace(/\s/g, '-')}`}>
                <span className="cl-time">{ist(i.payload.event_time ?? i.updated_at)} · <span className="cl-st">{i.status}</span></span>
                {inbox ? inbox(i) : <span>{i.payload.verb} · {i.subject}</span>}
                <Link className="cl-ev" to={`/xray?event=${encodeURIComponent(i.request_event_id)}`} title="Open in Pipeline X-Ray">{i.request_event_id}</Link>
              </li>
            ))}
          </ol>
          {items.length > 0 && trig && <button className="cl-btn cl-more" onClick={trigger}><FlaskConical size={14} />{trig.label}</button>}
        </aside>
      </div>
      <footer className="cl-foot">
        <span>Requests arrive as <code>partner.request</code> on <code>workflow.v1</code>; replies leave as <code>partner.*</code> on <code>raw.ops.v1</code> and go through Condense again.</span>
        <span>{board?.last_s_ago != null ? `last record ${Math.round(board.last_s_ago)} s ago` : 'no records yet'} · run {board?.run_id ?? '—'}</span>
      </footer>
      <ToastStack />
    </div>
  )
}

export const mins = (n?: number | null) => (n == null ? '—' : `${n > 0 ? '+' : ''}${Math.round(n)} min`)

/** Empty state with a one-click way to make the transform route a real case here. */
export function Blank({ name, title, children }: { name: string; title: string; children?: ReactNode }) {
  const trig = TRIGGER[name]
  const [sent, setSent] = useState(false)
  return (
    <div className="cl-blank">
      <b>{title}</b>
      {children && <span>{children}</span>}
      {trig && <button className="cl-btn pri" disabled={sent} onClick={() => post('/api/lab/inject', { kind: trig.kind }).then(() => setSent(true)).catch(() => {})}>
        <FlaskConical size={14} />{sent ? 'Sent — watch the inbox' : trig.label}</button>}
    </div>
  )
}
