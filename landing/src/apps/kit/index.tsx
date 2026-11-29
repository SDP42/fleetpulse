// v2 component kit (docs/next/UI-UX-SPEC.md §3): one look for every new surface.
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { ChevronDown, Cpu, Hash } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Spark } from '../ui'
import CountUp from '../../reactbits/CountUp'
import './kit.css'

export const TOPIC_COLOR: Record<string, string> = {
  'raw.vehicle.v1': '#4cc9f0', 'raw.ops.v1': '#f2a93b', 'raw.infra.v1': '#4fd18b', 'raw.context.v1': '#8fb8c9',
  'state.v1': '#e6e9e4', 'alerts.v1': '#f0524f', 'workflow.v1': '#9fb0bf', 'ml.v1': '#d68fb4', 'rejected.v1': '#f0524f',
}
export const topicColor = (t?: string) => TOPIC_COLOR[t ?? ''] ?? '#9fb0bf'

/** Floating panel over a map: blur, elevation, optional collapsible header. */
export function GlassPanel({ title, right, children, className = '', collapsible = false, defaultOpen = true }: {
  title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; collapsible?: boolean; defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className={`glass ${className}`}>
      {title != null && (
        <header className="glass-h">
          {collapsible ? (
            <button type="button" className="glass-t" aria-expanded={open} onClick={() => setOpen(!open)}>
              <ChevronDown size={14} className={open ? '' : 'rot'} aria-hidden />{title}
            </button>
          ) : <h2 className="glass-t">{title}</h2>}
          {right}
        </header>
      )}
      {open && <div className="glass-b">{children}</div>}
    </section>
  )
}

/** A number that rolls to its new value (600 ms), tabular numerals. */
export function Ticker({ value, decimals = 0, prefix = '', suffix = '' }: { value: number | null | undefined; decimals?: number; prefix?: string; suffix?: string }) {
  const reduce = useReducedMotion()
  const mv = useMotionValue(value ?? 0)
  const text = useTransform(mv, (v) => `${prefix}${v.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${suffix}`)
  useEffect(() => {
    if (value == null) return
    if (reduce) { mv.set(value); return }
    const c = animate(mv, value, { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] })
    return () => c.stop()
  }, [value, reduce])
  if (value == null) return <span className="tick" aria-label="no data">--</span>
  return <motion.span className="tick">{text}</motion.span>
}

/** Odometer readout (React Bits CountUp, roll mode): each digit column springs to its new value. B612 figures. */
export function Readout({ value, decimals = 0, suffix = '', className = '' }: { value: number | null | undefined; decimals?: number; suffix?: string; className?: string }) {
  const reduce = useReducedMotion()
  if (value == null || Number.isNaN(value)) return <span className={`readout ${className}`} aria-label="no data">--</span>
  if (reduce) return <span className={`readout ${className}`}>{value.toFixed(decimals)}{suffix}</span>
  return <span className={`readout ${className}`}><CountUp to={value} mode="roll" easing="spring" duration={0.9} trigger="load" decimals={decimals} suffix={suffix} /></span>
}

/** KPI: label, rolling number, delta chip, 40×16 sparkline. */
export function KpiTicker({ label, value, unit, delta, history, tone, decimals = 0, to }: {
  label: string; value: number | null | undefined; unit?: string; delta?: number | null; history?: number[]; tone?: string; decimals?: number; to?: string
}) {
  const body = (
    <>
      <small>{label}</small>
      <span className="kpi-v" style={tone ? { color: tone } : undefined}><Ticker value={value} decimals={decimals} />{unit && <em>{unit}</em>}</span>
      <span className="kpi-f">
        {delta != null && delta !== 0 && <span className={`delta ${delta > 0 ? 'up' : 'down'}`}>{delta > 0 ? '▲' : '▼'} {Math.abs(delta).toLocaleString('en-IN')}</span>}
        {history && history.length > 1 && <Spark data={history} w={40} h={16} color={tone ?? 'var(--sel)'} fill={false} />}
      </span>
    </>
  )
  return to ? <Link to={to} className="kpi">{body}</Link> : <div className="kpi">{body}</div>
}

const bandColor = (b: string) => (b === 'urgent' ? 'var(--crit)' : b === 'high' ? 'var(--warn)' : b === 'monitor' ? 'var(--sel)' : 'var(--live)')

/** Risk score with band colour and a trend arrow. */
export function RiskBadge({ R, band, prev }: { R: number; band: string; prev?: number | null }) {
  const trend = prev == null ? 0 : R - prev
  return (
    <span className="risk-badge" style={{ ['--b' as any]: bandColor(band) }} title={`Risk ${Math.round(R)} (${band}): a review-priority index, not a probability`}>
      <b><Ticker value={Math.round(R)} /></b>
      {trend !== 0 && <i aria-label={trend > 0 ? 'rising' : 'falling'}>{trend > 0 ? '↑' : '↓'}</i>}
    </span>
  )
}

const FACTOR: Record<string, string> = { D: 'Deadline', H: 'Health', E: 'Energy', C: 'Congestion', L: 'Loading bay', S: 'Safety' }

/** Six factor bars with point contributions; animate to new values; hover shows the meaning. */
export function FactorBars({ components, weights, codes = [] }: { components: Record<string, number | null>; weights: Record<string, number>; codes?: string[] }) {
  return (
    <div className="factors">
      {Object.keys(FACTOR).map((k) => {
        const v = components[k]
        const pts = v == null ? null : Math.round(v * (weights[k] ?? 0) * 100)
        const tone = v == null ? 'var(--faint)' : v > 0.66 ? 'var(--crit)' : v > 0.33 ? 'var(--warn)' : 'var(--live)'
        return (
          <div key={k} className="factor" title={`${FACTOR[k]}: component ${v == null ? 'unknown (provisional)' : v.toFixed(2)} × weight ${weights[k]}${codes.length ? ` · ${codes.join(', ')}` : ''}`}>
            <span>{FACTOR[k]}</span>
            <div className="fbar"><motion.i initial={false} animate={{ width: `${(v ?? 0) * 100}%` }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }} style={{ background: tone }} /></div>
            <em>{pts == null ? 'n/a' : `${pts} pts`}</em>
          </div>
        )
      })}
    </div>
  )
}

/** Event-id pill → opens the X-Ray inspector at that event. */
export function EvidenceChip({ id, topic }: { id: string; topic?: string }) {
  return (
    <Link className="ev-chip" to={`/xray?event=${encodeURIComponent(id)}`} style={{ ['--c' as any]: topicColor(topic) }} title="Open this event in Pipeline X-Ray">
      <Hash size={11} aria-hidden />{id}
    </Link>
  )
}

/** "computed in Condense · stage E · 3 ms" */
export function CondenseTag({ stage, ms, runtime }: { stage?: string; ms?: number | null; runtime?: string | null }) {
  const where = runtime && runtime !== 'condense' ? `computed by the transform (${runtime})` : 'computed in Condense'
  return (
    <span className="cdn-tag" title="Produced by the fleetpulse-processor transform, not by the app backend">
      <Cpu size={11} aria-hidden />{where}{stage ? ` · stage ${stage}` : ''}{ms != null ? ` · ${ms < 1 ? ms.toFixed(2) : Math.round(ms)} ms` : ''}
    </span>
  )
}

export type RibbonState = 'live' | 'stale' | 'unknown' | 'simulated' | 'sandbox'
/** First-class honesty states. */
export function StateRibbon({ state, children }: { state: RibbonState; children?: ReactNode }) {
  const label = { live: 'LIVE', stale: 'STALE', unknown: 'UNKNOWN', simulated: 'SIMULATED', sandbox: 'SANDBOX · synthetic' }[state]
  return <span className={`ribbon r-${state}`}>{label}{children ? <span> · {children}</span> : null}</span>
}

/** SVG beam: animated dash travelling along a path with a head dot. Use inside an <svg>. */
export function Beam({ d, color, dur = 0.7, delay = 0, width = 2 }: { d: string; color: string; dur?: number; delay?: number; width?: number }) {
  const reduce = useReducedMotion()
  if (reduce) return <path d={d} stroke={color} strokeWidth={width} fill="none" opacity={0.7} />
  return (
    <g>
      <path d={d} stroke={color} strokeOpacity={0.18} strokeWidth={width} fill="none" />
      <motion.path d={d} stroke={color} strokeWidth={width + 0.5} fill="none" strokeLinecap="round"
        initial={{ pathLength: 0, pathOffset: 0, opacity: 1 }} animate={{ pathLength: [0, 0.35, 0], pathOffset: [0, 0.65, 1], opacity: [1, 1, 0] }}
        transition={{ duration: dur + 0.3, delay, ease: 'easeInOut', times: [0, 0.7, 1] }} />
    </g>
  )
}

// ---------------------------------------------------------------- toast stack (bottom-left, global)
type T = { id: number; text: string; tone?: string }
let toasts: T[] = []
const tsubs = new Set<() => void>()
let tid = 0
export function pushToast(text: string, tone?: string) {
  const t = { id: ++tid, text, tone }
  toasts = [...toasts, t].slice(-4)
  tsubs.forEach((f) => f())
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== t.id); tsubs.forEach((f) => f()) }, 4200)
}
export function ToastStack() {
  const list = useSyncExternalStore((f) => (tsubs.add(f), () => tsubs.delete(f)), () => toasts)
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {list.map((t) => (
        <motion.div key={t.id} className="toast2" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ ['--c' as any]: t.tone ?? 'var(--condense)' }}>{t.text}</motion.div>
      ))}
    </div>
  )
}
