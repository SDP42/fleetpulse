// Ecosystem Theatre (UI-UX-SPEC §5.4): one stream, a whole city. The live City Twin + Condense node in the centre,
// partner clones around it. A beam fires when a clone's consumer path receives a transform record (workflow.v1) and
// back when it replies (raw.ops.v1). Latency chips are measured: transform emit time → arrival in this browser.
import { Play, Zap } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapView } from '../MapView'
import { Shell } from '../Shell'
import { get, ist, onLive, post, usePoll } from '../api'
import { Beam, pushToast, StateRibbon, topicColor } from '../kit'
import { useTwinData } from '../twin/data'
import { BRANDS, Mark } from '../../clones/CloneShell'
import './theatre.css'

const RING = ['voltgrid', 'servicebay', 'shieldsure', 'quickkart', 'center', 'pulsechat', 'wardroom', 'driver', 'eway'] as const
const LABEL: Record<string, string> = { voltgrid: 'VoltGrid', servicebay: 'ServiceBay', shieldsure: 'ShieldSure', quickkart: 'QuickKart', pulsechat: 'PulseChat', wardroom: 'Ward War-Room', eway: 'eWay Sandbox', driver: 'Driver · EV-07' }
const WHAT: Record<string, string> = { voltgrid: 'charge-point operator', servicebay: 'dealer workshop', shieldsure: 'insurer claims', quickkart: 'shipper SLA', pulsechat: 'customer chat', wardroom: 'ward control room', eway: 'e-way bill desk', driver: 'driver app' }
type Shot = { id: number; from: string; to: string; color: string }
type Tick = { id: number; at: number; topic: string; text: string; lat?: number; party?: string }

export default function Theatre() {
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 3000, ['trip'])
  const { data: live } = usePoll<any>('/api/geo/live', 2000)
  const { data: clones } = usePoll<any>('/api/clones', 3000, ['clone'])
  const { data: pipe } = usePoll<any>('/api/pipeline/live', 3000)
  const tw = useTwinData(fleet, live)
  const wrap = useRef<HTMLDivElement>(null)
  const cells = useRef<Record<string, HTMLElement | null>>({})
  const [pos, setPos] = useState<Record<string, [number, number]>>({})
  const [size, setSize] = useState<[number, number]>([1600, 900])
  const [shots, setShots] = useState<Shot[]>([])
  const [ticks, setTicks] = useState<Tick[]>([])
  const [flash, setFlash] = useState<Record<string, number>>({})
  const [lat, setLat] = useState<Record<string, number>>({})
  const [items, setItems] = useState<Record<string, any[]>>({})
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)

  // tile centres for beams
  useLayoutEffect(() => {
    const measure = () => {
      const w = wrap.current?.getBoundingClientRect()
      if (!w) return
      setSize([w.width, w.height])
      const p: Record<string, [number, number]> = {}
      for (const k of RING) { const r = cells.current[k]?.getBoundingClientRect(); if (r) p[k] = [r.x - w.x + r.width / 2, r.y - w.y + r.height / 2] }
      setPos(p)
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (wrap.current) ro.observe(wrap.current)
    return () => ro.disconnect()
  }, [])

  // seed tiles with each board's latest items
  useEffect(() => {
    const names = RING.filter((k) => k !== 'center' && k !== 'driver')
    Promise.all(names.map((n) => get<any>(`/api/clones/${n}?limit=3`).catch(() => null))).then((bs) => {
      const o: Record<string, any[]> = {}
      bs.forEach((b, i) => { if (b) o[names[i]] = b.items })
      setItems(o)
    })
  }, [clones?.run_id])

  useEffect(() => onLive((m) => {
    if (m.type === 'clone') {
      const c = m.data.clone as string
      const reply = m.data.via === 'reply'
      const sent = Date.parse(m.data.item?.payload?.event_time ?? '')
      const ms = !reply && sent ? Math.max(0, Date.now() - sent) : null
      const id = ++seq.current
      if (ms != null && ms > 8000) { // replayed from the socket buffer on connect: show it, but don't animate it as live
        setItems((it) => ({ ...it, [c]: [m.data.item, ...(it[c] ?? []).filter((x) => x.subject !== m.data.item.subject)].slice(0, 3) }))
        return
      }
      setShots((s) => [...s.slice(-14), { id, from: reply ? c : 'center', to: reply ? 'center' : c, color: reply ? topicColor('raw.ops.v1') : topicColor('workflow.v1') }])
      setTimeout(() => setShots((s) => s.filter((x) => x.id !== id)), 1400)
      setFlash((f) => ({ ...f, [c]: id }))
      if (ms != null && ms < 60000) setLat((l) => ({ ...l, [c]: ms }))
      setItems((it) => ({ ...it, [c]: [m.data.item, ...(it[c] ?? []).filter((x) => x.subject !== m.data.item.subject)].slice(0, 3) }))
      setTicks((t) => [{ id, at: Date.now(), topic: reply ? 'raw.ops.v1' : 'workflow.v1', party: c, lat: ms ?? undefined,
        text: reply ? `${LABEL[c]} replied · ${m.data.reply_type}` : `${LABEL[c]} ← ${m.data.item?.payload?.verb} ${m.data.item?.subject}` }, ...t].slice(0, 14))
    } else if (m.type === 'alert') {
      const id = ++seq.current
      setTicks((t) => [{ id, at: Date.now(), topic: 'alerts.v1', text: `${m.data.event_type} · ${m.data.trip_id ?? ''} · R ${Math.round(m.data.score ?? 0)}` }, ...t].slice(0, 14))
    } else if (m.type === 'trip' && m.data.vehicle_id === 'EV-07') {
      setFlash((f) => ({ ...f, driver: ++seq.current }))
    }
  }), [])

  async function trigger() {
    setBusy(true)
    try {
      await post('/api/lab/inject', { kind: 'battery_overheat', target: 'EV-07', value: 62 })
      await post('/api/lab/inject', { kind: 'harsh_braking', target: 'EV-07' })
      await post('/api/lab/inject', { kind: 'flood', target: 'HS-KURLA-LBS' })
      await post('/api/lab/inject', { kind: 'battery_overheat', target: 'EV-07', value: 64 })
      pushToast('Injected: EV-07 overheats, brakes hard, LBS Marg floods → watch Condense fan out')
    } catch { pushToast('Scenario Lab unavailable', 'var(--crit)') } finally { setBusy(false) }
  }

  const ev07 = (fleet?.trips ?? []).find((t: any) => t.vehicle_id === 'EV-07' || t.delivery_id === 'DL-17')
  const m = pipe?.metrics?.payload
  const st = pipe?.status
  const beams = useMemo(() => shots.filter((s) => pos[s.from] && pos[s.to]).map((s) => {
    const [x1, y1] = pos[s.from], [x2, y2] = pos[s.to]
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - 40
    return { ...s, d: `M${x1},${y1} Q${mx},${my} ${x2},${y2}` }
  }), [shots, pos])

  return (
    <Shell theme="ops" title="Ecosystem Theatre">
      <div className="th">
        <div className="th-top">
          <div><h1>One stream, a whole city</h1><p className="muted">Every tile is a different company reading the same Condense pipeline through its own consumer path.</p></div>
          <div className="th-actions">
            <span className={`chip pipe-pill ${st?.state ?? 'local'}`} title={st?.reason}><i />{st?.label ?? '…'}</span>
            <StateRibbon state="simulated">synthetic fleet · sandbox partners</StateRibbon>
            <button className="btn primary" disabled={busy} onClick={trigger}><Zap size={15} />Trigger: EV-07 overheats on SEG-12</button>
          </div>
        </div>
        <div className="th-grid" ref={wrap}>
          {RING.map((k) => k === 'center' ? (
            <section key={k} className="th-center" ref={(e) => { cells.current[k] = e }} aria-label="City Twin and the Condense pipeline">
              <MapView theme="dark" vans={tw.vans} zoom={11.4} pitch={50} twin={{ ...tw.twin, orbit: true }} sunAt={fleet?.as_of} />
              <div className="th-core" aria-hidden><i /><b>CONDENSE</b><small>{m ? `${m.in_per_s} in/s   ${m.out_per_s} out/s` : 'fleetpulse-processor'}</small></div>
            </section>
          ) : k === 'driver' ? (
            <section key={`${k}-${flash.driver ?? 0}`} className={`th-tile th-driver ${flash.driver ? 'recv' : ''}`} ref={(e) => { cells.current[k] = e }}>
              <header><span className="th-phone" aria-hidden /> <b>{LABEL.driver}</b><small>{WHAT.driver}</small></header>
              {ev07 ? <div className="th-dr">
                <div className="th-big">{ev07.delivery_id}</div>
                <div className="cl-kv"><span>ETA</span><b>{ist(ev07.eta)} · {ev07.lateness_min > 0 ? `+${Math.round(ev07.lateness_min)} min` : 'on time'}</b></div>
                <div className="cl-kv"><span>Battery at drop</span><b>{ev07.arrival_soc_pct ?? '—'}%</b></div>
                <div className="th-codes">{(ev07.reason_codes ?? []).slice(0, 3).map((r: string) => <span key={r} className="chip warn">{r.replaceAll('_', ' ').toLowerCase()}</span>)}</div>
              </div> : <p className="muted">Waiting for EV-07…</p>}
            </section>
          ) : (
            <Link key={`${k}-${flash[k] ?? 0}`} to={`/c/${k}`} className={`th-tile ${flash[k] ? 'recv' : ''}`} ref={(e) => { cells.current[k] = e }}
              style={{ ['--brand' as any]: BRANDS[k].color }}>
              <header><Mark name={k} size={22} /><b>{LABEL[k]}</b><small>{WHAT[k]}</small>{lat[k] != null && <em className="th-lat">+{(lat[k] / 1000).toFixed(1)} s</em>}</header>
              <ol>
                {(items[k] ?? []).slice(0, 3).map((i: any) => (
                  <li key={i.subject}><span>{i.payload?.verb?.replaceAll('_', ' ')} · <b>{i.subject}</b></span><i className={`th-st ${i.status === 'new' ? 'new' : 'done'}`}>{i.status === 'new' ? 'new' : i.status}</i></li>
                ))}
                {!(items[k] ?? []).length && <li className="muted">quiet: nothing routed yet</li>}
              </ol>
              <footer>{clones?.clones?.find((c: any) => c.name === k)?.group ?? '…'}</footer>
            </Link>
          ))}
          <svg className="th-beams" viewBox={`0 0 ${size[0]} ${size[1]}`} aria-hidden>
            {beams.map((b) => <Beam key={b.id} d={b.d} color={b.color} width={1.5} dur={0.7} />)}
          </svg>
        </div>
        <div className="th-ribbon" aria-label="Recent pipeline events">
          <Play size={14} aria-hidden />
          {ticks.length ? ticks.map((t) => (
            <span key={t.id} className="th-tick"><i style={{ background: topicColor(t.topic) }} />{t.text}{t.lat != null && <em>+{(t.lat / 1000).toFixed(1)} s</em>}</span>
          )) : <span className="muted">Press Trigger, or wait for the stream: each partner hears only what the transform routes to it.</span>}
        </div>
      </div>
    </Shell>
  )
}
