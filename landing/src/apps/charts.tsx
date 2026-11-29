// Chart kit (dataviz method): thin marks, 4px rounded data-ends from one baseline, 2px lines + 10% area wash,
// hairline recessive grid, one y-axis, hover tooltips with generous hit targets, text in ink tokens (never series color).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { monotonePath } from './ui'

// Categorical (validated on #12171c dark surface: CVD ΔE ≥ 8.4, normal ≥ 19.3, contrast ≥ 3:1) — fixed order, never cycled.
export const SERIES = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767']
export const STATUS = { good: 'var(--live)', warning: 'var(--warn)', critical: 'var(--crit)', info: 'var(--sel)' }

const nice = (max: number) => {
  if (max <= 0) return [0, 1]
  const p = 10 ** Math.floor(Math.log10(max)), m = max / p
  const step = (m <= 1.5 ? 0.25 : m <= 3 ? 0.5 : m <= 7 ? 1 : 2) * p
  const top = Math.ceil(max / step) * step
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => +(i * step).toFixed(6))
}
const fmtN = (v: number) => (Math.abs(v) >= 10000 ? `${(v / 1000).toFixed(v >= 100000 ? 0 : 1)}K` : v.toLocaleString(undefined, { maximumFractionDigits: 1 }))

function Tip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return <div className="ch-tip" style={{ left: x, top: y }} role="status">{children}</div>
}

/** Horizontal bars: ranking / magnitude by category. Value at the tip; status color only when the bar encodes state. */
export function HBars({ rows, unit = '', max, color = SERIES[0], valueFmt = fmtN }: {
  rows: { label: string; value: number; color?: string; note?: string }[]; unit?: string; max?: number; color?: string; valueFmt?: (v: number) => string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const m = max ?? Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <div className="ch-empty">No data yet</div>
  return (
    <ol className="ch-hbars">
      {rows.map((r, i) => (
        <li key={r.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className={hover === i ? 'on' : ''}>
          <span className="ch-hb-l" title={r.label}>{r.label}</span>
          <span className="ch-hb-t"><i style={{ width: `${Math.max(1.5, (r.value / m) * 100)}%`, background: r.color ?? color }} /></span>
          <span className="ch-hb-v mono">{valueFmt(r.value)}{unit}</span>
          {hover === i && r.note && <span className="ch-hb-note">{r.note}</span>}
        </li>
      ))}
    </ol>
  )
}

/** Vertical columns with a clean y-axis and per-column hover. `tone(i)` lets a column carry status (e.g. late > 0). */
export function Columns({ data, height = 170, unit = '', tone, label }: {
  data: { x: string; y: number; tip?: string }[]; height?: number; unit?: string; tone?: (d: { x: string; y: number }, i: number) => string | undefined; label?: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const ticks = nice(Math.max(...data.map((d) => d.y), 0))
  const top = ticks.at(-1) || 1
  const maxI = data.reduce((b, d, i) => (d.y > data[b].y ? i : b), 0)
  if (!data.length) return <div className="ch-empty">No data yet</div>
  return (
    <figure className="ch-cols" aria-label={label}>
      <div className="ch-yax" style={{ height }}>{ticks.slice().reverse().map((t) => <span key={t} className="mono">{fmtN(t)}</span>)}</div>
      <div className="ch-plot" style={{ height }}>
        {ticks.map((t) => <i key={t} className="ch-grid" style={{ bottom: `${(t / top) * 100}%` }} />)}
        <div className="ch-colrow" style={{ gridTemplateColumns: `repeat(${data.length}, 1fr)` }}>
          {data.map((d, i) => (
            <div key={d.x + i} className="ch-col" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <i style={{ height: `${(d.y / top) * 100}%`, background: tone?.(d, i) ?? SERIES[0], opacity: hover == null || hover === i ? 1 : 0.55 }} />
              {(i === maxI || hover === i) && d.y > 0 && <b className="ch-cap mono" style={{ bottom: `calc(${(d.y / top) * 100}% + 4px)` }}>{fmtN(d.y)}{unit}</b>}
              {hover === i && d.tip && <Tip x={0} y={-8}>{d.tip}</Tip>}
            </div>
          ))}
        </div>
      </div>
      <div className="ch-xax" style={{ gridTemplateColumns: `repeat(${data.length}, 1fr)` }}>
        {data.map((d, i) => <span key={d.x + i} className="mono">{data.length > 12 && i % Math.ceil(data.length / 8) ? '' : d.x}</span>)}
      </div>
    </figure>
  )
}

/** Line (+10% area wash) over an ordered x with a crosshair + tooltip. Single y-axis; end value labelled. */
export function Line({ points, height = 160, color = SERIES[0], unit = '', yMin, label }: {
  points: { x: string; y: number }[]; height?: number; color?: string; unit?: string; yMin?: number; label?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [hi, setHi] = useState<number | null>(null)
  const W = 600, H = height
  const { ticks, lo, top, path, area, pts } = useMemo(() => {
    const ys = points.map((p) => p.y)
    const lo = yMin ?? Math.min(0, ...ys)
    const ticks = nice(Math.max(1, ...ys) - lo).map((t) => t + lo)
    const top = ticks.at(-1)!
    const pts = points.map((p, i) => [points.length < 2 ? W : (i / (points.length - 1)) * W, H - ((p.y - lo) / (top - lo || 1)) * H] as const)
    const path = monotonePath(pts.map((p) => [p[0], p[1]] as [number, number]))
    return { ticks, lo, top, path, area: pts.length ? `${path}L${W},${H}L0,${H}Z` : '', pts }
  }, [points, H, yMin])
  if (points.length < 2) return <div className="ch-empty">{points.length === 1 ? `${points[0].y.toLocaleString('en-IN')}${unit} at ${points[0].x}. The run just started; the line draws from the next minute.` : 'Waiting for the first data point of this run…'}</div>
  const last = pts.at(-1)!, cur = hi != null ? pts[hi] : null
  return (
    <figure className="ch-line" aria-label={label}>
      <div className="ch-yax" style={{ height: H }}>{ticks.slice().reverse().map((t) => <span key={t} className="mono">{fmtN(t)}</span>)}</div>
      <div className="ch-plot" ref={ref} style={{ height: H }}
        onMouseMove={(e) => { const r = ref.current!.getBoundingClientRect(); setHi(Math.round(((e.clientX - r.left) / r.width) * (points.length - 1))) }}
        onMouseLeave={() => setHi(null)}>
        {ticks.map((t) => <i key={t} className="ch-grid" style={{ bottom: `${((t - lo) / (top - lo || 1)) * 100}%` }} />)}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H} aria-hidden>
          <path d={area} fill={color} opacity={0.06} />
          <path d={path} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        <span className="ch-dot" style={{ left: `${(last[0] / W) * 100}%`, top: last[1], background: color }} />
        <b className="ch-end mono" style={{ top: last[1] }}>{fmtN(points.at(-1)!.y)}{unit}</b>
        {cur && <>
          <i className="ch-cross" style={{ left: `${(cur[0] / W) * 100}%` }} />
          <span className="ch-dot" style={{ left: `${(cur[0] / W) * 100}%`, top: cur[1], background: color }} />
          <Tip x={(cur[0] / W) * (ref.current?.clientWidth ?? 0)} y={cur[1] - 10}><b className="mono">{fmtN(points[hi!].y)}{unit}</b><span>{points[hi!].x}</span></Tip>
        </>}
      </div>
      <div className="ch-xax ch-xax-line"><span className="mono">{points[0].x}</span><span className="mono">{points[Math.floor(points.length / 2)].x}</span><span className="mono">{points.at(-1)!.x}</span></div>
    </figure>
  )
}

/** Rolling client-side history keyed by a label (for live line charts). */
export function useSeries(value: number | null | undefined, label: string | null | undefined, n = 60) {
  const [pts, setPts] = useState<{ x: string; y: number }[]>([])
  useEffect(() => {
    if (value == null || !label) return
    setPts((p) => (p.at(-1)?.x === label ? p : [...p, { x: label, y: value }].slice(-n)))
  }, [value, label])
  return pts
}
