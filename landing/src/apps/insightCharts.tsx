// Advanced instrument charts for /insights, computed from the live trip states (no sampling, no fake data).
// SankeyFlow (hub → cause → outcome), RiskScatter (lateness vs risk, quadrants), FactorHeat (trips × six factors),
// Donut (automation tiers), Bullets (hub on-time vs target), SegBar (topic mix).
import { sankey, sankeyLinkHorizontal } from 'd3-sankey'
import { arc as d3arc, pie as d3pie } from 'd3-shape'
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

const ROLE = { normal: '#4fd18b', select: '#4cc9f0', caution: '#f2a93b', warning: '#f0524f', route: '#e05ad6', steel: '#9fb0bf' }
const bandCol = (b: string) => (b === 'urgent' ? ROLE.warning : b === 'high' ? ROLE.caution : b === 'monitor' ? ROLE.select : ROLE.normal)
export const REASON: Record<string, string> = { LATE: 'Projected late', ROAD_DELAY: 'Road congestion', BAY_WAIT: 'Bay wait', LOW_RESERVE: 'Battery below reserve',
  TEMP_SUSTAINED: 'Overheating', VIBRATION: 'Vibration', SAFETY_PATTERN: 'Harsh driving', HAZARD_FLOOD: 'Flooded road', DATA_STALE: 'Stale data',
  FAULT_CODE: 'Fault code', FIRST_ATTEMPT_RISK: 'First attempt risk', CHARGER_UNRELIABLE: 'Unreliable charger', CRITICAL_FLAG: 'Critical flag' }
const hubOf = (t: any) => (String(t.zone_id ?? '').match(/^H-([A-Z]+)/)?.[1] ?? 'other')

function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; body: React.ReactNode } | null>(null)
  const node = tip ? <div className="ic-tip" style={{ left: tip.x, top: tip.y }}>{tip.body}</div> : null
  return { tip, setTip, node }
}

/** Where lateness comes from: delivery hub → strongest cause → outcome, sized by deliveries. */
export function SankeyFlow({ trips }: { trips: any[] }) {
  const W = 760, H = 330
  const { setTip, node } = useTip()
  const box = useRef<HTMLDivElement>(null)
  const [hot, setHot] = useState<string | null>(null)
  const g = useMemo(() => {
    const links = new Map<string, number>()
    const add = (a: string, b: string) => links.set(`${a}→${b}`, (links.get(`${a}→${b}`) ?? 0) + 1)
    for (const t of trips) {
      const hub = `hub:${hubOf(t)}`
      const codes: string[] = (t.reason_codes ?? []).filter((c: string) => c !== 'LATE')
      const cause = `cause:${codes[0] ?? 'NONE'}`
      const out = `out:${t.lateness_min > 0 ? 'late' : 'on time'}`
      add(hub, cause); add(cause, out)
    }
    const names = [...new Set([...links.keys()].flatMap((k) => k.split('→')))]
    const idx = new Map(names.map((n, i) => [n, i]))
    if (!names.length) return null
    const s = sankey<{ name: string }, {}>().nodeWidth(10).nodePadding(10).extent([[1, 6], [W - 1, H - 6]]).nodeSort(null as any)
    return s({ nodes: names.map((name) => ({ name })), links: [...links.entries()].map(([k, v]) => { const [a, b] = k.split('→'); return { source: idx.get(a)!, target: idx.get(b)!, value: v } }) })
  }, [JSON.stringify(trips.map((t) => [t.zone_id, t.reason_codes, t.lateness_min > 0]))])
  if (!g) return <div className="ch-empty">Waiting for deliveries…</div>
  const label = (n: string) => { const [k, v] = n.split(':'); return k === 'cause' ? (v === 'NONE' ? 'No risk factor' : REASON[v] ?? v.toLowerCase()) : k === 'hub' ? (v === 'other' ? 'Unassigned' : `Hub ${v}`) : v }
  const colOf = (n: string) => n.startsWith('out:') ? (n === 'out:late' ? ROLE.caution : ROLE.normal) : n.startsWith('hub:') ? ROLE.steel : n === 'cause:NONE' ? '#5f6870' : ROLE.select
  return (
    <div className="ic-wrap" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} className="ic-svg" role="img" aria-label="Deliveries flowing from hub to cause to outcome">
        {g.links.map((l: any, i) => {
          const a = l.source.name, b = l.target.name
          const on = !hot || hot === a || hot === b
          return <path key={i} d={sankeyLinkHorizontal()(l) ?? ''} fill="none" stroke={b.startsWith('out:') ? colOf(b) : colOf(a)} strokeOpacity={on ? 0.34 : 0.06} strokeWidth={Math.max(1, l.width)}
            onMouseMove={(e) => { const r = box.current!.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, body: <><b>{l.value} deliveries</b><span>{label(a)} → {label(b)}</span></> }) }}
            onMouseLeave={() => setTip(null)} />
        })}
        {g.nodes.map((n: any) => (
          <g key={n.name} onMouseEnter={() => setHot(n.name)} onMouseLeave={() => setHot(null)} style={{ cursor: 'default' }}>
            <rect x={n.x0} y={n.y0} width={n.x1 - n.x0} height={Math.max(2, n.y1 - n.y0)} rx={1.5} fill={colOf(n.name)} />
            <text x={n.x0 < W / 2 ? n.x1 + 7 : n.x0 - 7} y={(n.y0 + n.y1) / 2} dy="0.35em" textAnchor={n.x0 < W / 2 ? 'start' : 'end'} className="ic-lab">
              {label(n.name)} <tspan className="ic-num">{n.value}</tspan>
            </text>
          </g>
        ))}
      </svg>
      {node}
    </div>
  )
}

/** Every live delivery: minutes vs promise (x) against risk R (y). Quadrants make the triage obvious. */
export function RiskScatter({ trips }: { trips: any[] }) {
  const W = 760, H = 330, P = { l: 40, r: 16, t: 14, b: 30 }
  const nav = useNavigate()
  const { setTip, node } = useTip()
  const box = useRef<HTMLDivElement>(null)
  const xs = trips.map((t) => t.lateness_min ?? 0)
  const lo = Math.min(-20, Math.floor(Math.min(...xs, 0) / 10) * 10), hi = Math.max(30, Math.ceil(Math.max(...xs, 0) / 10) * 10)
  const X = (v: number) => P.l + ((v - lo) / (hi - lo)) * (W - P.l - P.r)
  const Y = (r: number) => H - P.b - (r / 100) * (H - P.t - P.b)
  const ticks = Array.from({ length: Math.floor((hi - lo) / 10) + 1 }, (_, i) => lo + i * 10)
  return (
    <div className="ic-wrap" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} className="ic-svg" role="img" aria-label="Deliveries by minutes late and risk">
        <rect x={X(0)} y={Y(100)} width={X(hi) - X(0)} height={Y(60) - Y(100)} fill={ROLE.warning} opacity={0.06} />
        <text x={X(hi) - 6} y={Y(100) + 14} textAnchor="end" className="ic-quad">LATE AND HIGH RISK</text>
        <text x={X(lo) + 6} y={Y(0) - 8} className="ic-quad">EARLY, ROUTINE</text>
        {[0, 25, 50, 75, 100].map((r) => <g key={r}><line x1={P.l} x2={W - P.r} y1={Y(r)} y2={Y(r)} className="ic-grid" /><text x={P.l - 8} y={Y(r)} dy="0.35em" textAnchor="end" className="ic-ax">{r}</text></g>)}
        {ticks.map((v) => <text key={v} x={X(v)} y={H - 10} textAnchor="middle" className="ic-ax">{v > 0 ? `+${v}` : v}</text>)}
        <line x1={X(0)} x2={X(0)} y1={P.t} y2={H - P.b} stroke={ROLE.route} strokeWidth={1} strokeDasharray="3 3" />
        <text x={X(0) + 5} y={P.t + 10} className="ic-ax" fill={ROLE.route}>promise</text>
        <line x1={P.l} x2={W - P.r} y1={Y(60)} y2={Y(60)} stroke={ROLE.caution} strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />
        {trips.map((t) => {
          const r = 4 + Math.min(7, (t.remaining_km ?? 0) / 2)
          return (
            <circle key={t.trip_id} cx={X(t.lateness_min ?? 0)} cy={Y(t.risk?.R ?? 0)} r={r} fill={bandCol(t.risk?.band)} fillOpacity={0.28} stroke={bandCol(t.risk?.band)} strokeWidth={1.4}
              style={{ cursor: 'pointer', transition: 'cx .6s cubic-bezier(.16,1,.3,1), cy .6s cubic-bezier(.16,1,.3,1)' }}
              onClick={() => nav(`/ops?trip=${t.trip_id}`)}
              onMouseMove={(e) => { const b = box.current!.getBoundingClientRect(); setTip({ x: e.clientX - b.left, y: e.clientY - b.top, body: <><b>{t.delivery_id} · {t.vehicle_id}</b><span>R {Math.round(t.risk?.R ?? 0)} · {t.lateness_min > 0 ? `+${Math.round(t.lateness_min)} min` : 'on time'} · {(t.remaining_km ?? 0).toFixed(1)} km left</span><em>click to open in Dispatch</em></> }) }}
              onMouseLeave={() => setTip(null)} />
          )
        })}
        <text x={4} y={P.t} className="ic-ax">R</text>
      </svg>
      {node}
    </div>
  )
}

/** The riskiest deliveries against the six factors: each cell is the factor's points in R. */
export function FactorHeat({ trips, n = 12 }: { trips: any[]; n?: number }) {
  const F: [string, string][] = [['D', 'Deadline'], ['H', 'Health'], ['E', 'Energy'], ['C', 'Congestion'], ['L', 'Loading bay'], ['S', 'Safety']]
  const top = [...trips].sort((a, b) => (b.risk?.R ?? 0) - (a.risk?.R ?? 0)).slice(0, n)
  const nav = useNavigate()
  return (
    <div className="ic-heat" role="table" aria-label="Risk points per factor for the riskiest deliveries">
      <div className="ic-heat-row ic-heat-h" role="row"><span role="columnheader">Delivery</span>{F.map(([k, l]) => <span key={k} role="columnheader" title={l}>{l}</span>)}<span role="columnheader">R</span></div>
      {top.map((t) => (
        <button key={t.trip_id} className="ic-heat-row" role="row" onClick={() => nav(`/ops?trip=${t.trip_id}`)}>
          <span className="mono" role="cell">{t.delivery_id}</span>
          {F.map(([k]) => {
            const v = t.risk?.components?.[k]
            const pts = v == null ? null : Math.round(v * (t.risk?.weights?.[k] ?? 0) * 100)
            const a = v == null ? 0 : Math.min(1, v)
            const col = v == null ? 'transparent' : a > 0.66 ? ROLE.warning : a > 0.33 ? ROLE.caution : ROLE.normal
            return <span key={k} role="cell" className={`ic-cell ${v == null ? 'na' : ''}`} style={{ ['--a' as any]: 0.1 + a * 0.75, ['--c' as any]: col }}>{pts == null ? 'n/a' : pts}</span>
          })}
          <span className="mono ic-r" role="cell" style={{ color: bandCol(t.risk?.band) }}>{Math.round(t.risk?.R ?? 0)}</span>
        </button>
      ))}
    </div>
  )
}

export function Donut({ parts, center, sub }: { parts: { label: string; value: number; color: string }[]; center: string | number; sub: string }) {
  const S = 168, R = S / 2
  const arcs = d3pie<{ label: string; value: number; color: string }>().value((d) => d.value).sort(null).padAngle(0.025)(parts)
  const a = d3arc<any>().innerRadius(R - 22).outerRadius(R - 6).cornerRadius(2)
  return (
    <div className="ic-donut">
      <svg viewBox={`0 0 ${S} ${S}`} width={S} height={S} role="img" aria-label={sub}>
        <g transform={`translate(${R},${R})`}>
          <circle r={R - 14} fill="none" stroke="#1f262d" strokeWidth={16} />
          {arcs.map((d) => <path key={d.data.label} d={a(d) ?? ''} fill={d.data.color}><title>{`${d.data.label}: ${d.data.value}`}</title></path>)}
          <text textAnchor="middle" dy="0.1em" className="ic-donut-v">{center}</text>
          <text textAnchor="middle" dy="1.7em" className="ic-ax">{sub}</text>
        </g>
      </svg>
      <ul className="ic-legend">{parts.map((p) => <li key={p.label}><i style={{ background: p.color }} />{p.label}<b>{p.value}</b></li>)}</ul>
    </div>
  )
}

/** On-time % per hub against a target, as bullet charts (bar = actual, tick = target, band = acceptable). */
export function Bullets({ rows, target = 90 }: { rows: { label: string; value: number; note: string }[]; target?: number }) {
  return (
    <ul className="ic-bullets">
      {rows.map((r) => (
        <li key={r.label} title={r.note}>
          <span className="ic-b-l">{r.label}</span>
          <span className="ic-b-t">
            <i className="ic-b-band" style={{ width: `${target}%` }} />
            <i className="ic-b-bar" style={{ width: `${r.value}%`, background: r.value >= target ? ROLE.normal : r.value >= 60 ? ROLE.caution : ROLE.warning }} />
            <i className="ic-b-tick" style={{ left: `${target}%` }} />
          </span>
          <span className="ic-b-v mono">{r.value}%</span>
        </li>
      ))}
    </ul>
  )
}

/** One segmented bar: the share of each Kafka topic in everything this run carried. */
export function SegBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1
  return (
    <div className="ic-seg">
      <div className="ic-seg-bar">{parts.map((p) => <i key={p.label} style={{ flexGrow: p.value, background: p.color }} title={`${p.label}: ${p.value.toLocaleString('en-IN')}`} />)}</div>
      <ul className="ic-legend cols">{parts.map((p) => <li key={p.label}><i style={{ background: p.color }} /><span className="mono">{p.label}</span><b>{((100 * p.value) / total).toFixed(1)}%</b></li>)}</ul>
    </div>
  )
}
