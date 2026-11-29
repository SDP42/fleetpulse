// Small shared visual primitives: sparkline, ring gauge, history buffer, toast, request runner.
import { useEffect, useRef, useState } from 'react'
import { get, post } from './api'

/** Monotone cubic path (Fritsch-Carlson): smooth like an instrument trace, never overshoots the data. */
export function monotonePath(pts: [number, number][]) {
  const n = pts.length
  if (n < 2) return ''
  if (n === 2) return `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}L${pts[1][0].toFixed(1)},${pts[1][1].toFixed(1)}`
  const dx: number[] = [], m: number[] = [], t: number[] = []
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1) }
  t[0] = m[0]; t[n - 1] = m[n - 2]
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i])
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3
    d += `C${(pts[i][0] + h).toFixed(1)},${(pts[i][1] + h * t[i]).toFixed(1)} ${(pts[i + 1][0] - h).toFixed(1)},${(pts[i + 1][1] - h * t[i + 1]).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`
  }
  return d
}

/** Trend trace: hairline baseline with end ticks, monotone curve, end marker. Flat data draws a flat line, honestly. */
export function Spark({ data, w = 120, h = 32, color = 'var(--live)', fill = true }: { data: number[]; w?: number; h?: number; color?: string; fill?: boolean }) {
  if (data.length < 2) return <svg width={w} height={h} aria-hidden><line x1={0} x2={w} y1={h - 1.5} y2={h - 1.5} stroke="var(--line)" strokeDasharray="2 3" /></svg>
  const lo = Math.min(...data), hi = Math.max(...data), span = hi - lo
  const pad = 3
  const pts = data.map((v, i) => [(i / (data.length - 1)) * (w - 4) + 1, span ? h - pad - ((v - lo) / span) * (h - pad * 2) : h / 2] as [number, number])
  const d = monotonePath(pts)
  const last = pts.at(-1)!
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden style={{ display: 'block', overflow: 'visible' }}>
      <line x1={0} x2={w} y1={h - 0.5} y2={h - 0.5} stroke="var(--line)" />
      <line x1={0.5} x2={0.5} y1={h - 4} y2={h} stroke="var(--line)" />
      <line x1={w - 0.5} x2={w - 0.5} y1={h - 4} y2={h} stroke="var(--line)" />
      {fill && <path d={`${d}L${last[0]},${h}L${pts[0][0]},${h}Z`} fill={color} opacity={0.07} />}
      <path d={d} fill="none" stroke={color} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" />
      <rect x={last[0] - 2} y={last[1] - 2} width={4} height={4} fill="var(--panel)" stroke={color} strokeWidth={1.2} />
    </svg>
  )
}

/** Arc gauge: 240 deg sweep, graduations every 10 %, a pointer and a B612 readout. Replaces the plain progress ring. */
export function Ring({ value, max = 100, size = 64, stroke = 7, color = 'var(--live)', label }: { value: number; max?: number; size?: number; stroke?: number; color?: string; label?: string }) {
  const f = Math.max(0, Math.min(1, value / max))
  const c = size / 2, r = c - Math.max(2, stroke * 0.45) - 1, a0 = 150, sweep = 240
  const pt = (deg: number, rr: number) => [c + rr * Math.cos((deg * Math.PI) / 180), c + rr * Math.sin((deg * Math.PI) / 180)]
  const arc = (from: number, to: number, rr: number) => {
    const [x1, y1] = pt(from, rr), [x2, y2] = pt(to, rr)
    return `M${x1.toFixed(2)},${y1.toFixed(2)}A${rr},${rr} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)},${y2.toFixed(2)}`
  }
  const sw = Math.max(1.5, stroke * 0.42)
  const ticks = Array.from({ length: 11 }, (_, i) => a0 + (sweep * i) / 10)
  const [px, py] = pt(a0 + sweep * f, r - sw * 1.6)
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? `${Math.round(value)} of ${max}`}>
      <path d={arc(a0, a0 + sweep, r)} fill="none" stroke="var(--panel-2)" strokeWidth={sw} strokeLinecap="butt" />
      {f > 0 && <path d={arc(a0, a0 + sweep * f, r)} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="butt" style={{ transition: 'd .6s cubic-bezier(.16,1,.3,1)' }} />}
      {ticks.map((t, i) => { const [x1, y1] = pt(t, r + sw / 2 + 0.5), [x2, y2] = pt(t, r + sw / 2 + (i % 5 ? 1.8 : 3)); return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--faint)" strokeWidth={0.8} /> })}
      {size >= 48 && <><line x1={c} y1={c} x2={px} y2={py} stroke="var(--ink)" strokeWidth={1.2} strokeLinecap="round" opacity={0.85} />
      <circle cx={c} cy={c} r={1.8} fill="var(--ink)" /></>}
      <text x="50%" y={size >= 48 ? c + r * 0.62 : c} dominantBaseline="central" textAnchor="middle" fill="var(--ink)" style={{ font: `700 ${Math.max(9, size * 0.22)}px var(--mono)` }}>{label ?? Math.round(value)}</text>
    </svg>
  )
}

/** Keep a rolling window of a value that changes over time (for sparklines). */
export function useHistory(v: number | null | undefined, n = 40) {
  const [hist, setHist] = useState<number[]>([])
  const last = useRef<number | null>(null)
  useEffect(() => {
    if (v == null || Number.isNaN(v)) return
    last.current = v
    setHist((h) => [...h, v].slice(-n))
  }, [v])
  return hist
}

export function useToast() {
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => { if (!msg) return; const id = setTimeout(() => setMsg(null), 3800); return () => clearTimeout(id) }, [msg])
  return { toast: setMsg, node: msg ? <div className="toast" role="status">{msg}</div> : null }
}

export type Act = { label: string; method: 'GET' | 'POST'; path: string; body?: any; primary?: boolean; confirm?: string | null }
export async function runAct(a: Act) {
  return a.method === 'GET' ? get(a.path) : post(a.path, a.body ?? {})
}

export const tone = (v: number, warn: number, crit: number, higherIsBad = true) =>
  higherIsBad ? (v >= crit ? 'var(--crit)' : v >= warn ? 'var(--warn)' : 'var(--live)') : (v <= crit ? 'var(--crit)' : v <= warn ? 'var(--warn)' : 'var(--live)')
