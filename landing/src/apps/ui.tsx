// Small shared visual primitives: sparkline, ring gauge, history buffer, toast, request runner.
import { useEffect, useRef, useState } from 'react'
import { get, post } from './api'

export function Spark({ data, w = 120, h = 32, color = 'var(--live)', fill = true }: { data: number[]; w?: number; h?: number; color?: string; fill?: boolean }) {
  if (data.length < 2) return <svg width={w} height={h} aria-hidden />
  const lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - 3 - ((v - lo) / span) * (h - 6)])
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden style={{ display: 'block' }}>
      {fill && <path d={`${d}L${w},${h}L0,${h}Z`} fill={color} opacity={0.12} />}
      <path d={d} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r={2.6} fill={color} />
    </svg>
  )
}

export function Ring({ value, max = 100, size = 64, stroke = 7, color = 'var(--live)', label }: { value: number; max?: number; size?: number; stroke?: number; color?: string; label?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, value / max))
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? `${Math.round(value)} of ${max}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--panel-2)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${c * f} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray .7s cubic-bezier(.16,1,.3,1)' }} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fill="var(--ink)" style={{ font: `700 ${size * 0.24}px var(--mono)` }}>{label ?? Math.round(value)}</text>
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
