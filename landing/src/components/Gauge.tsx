import { motion, useReducedMotion } from 'motion/react'

/** Calibrated arc gauge (240 deg): graduations every 5, majors every 25, band arcs, a sprung needle, B612 readout. */
export function Gauge({ value, size = 200, label, tone, critical = false }: { value: number; size?: number; label: string; tone: string; critical?: boolean }) {
  const reduce = useReducedMotion()
  const c = size / 2, r = size * 0.4, a0 = 150, sweep = 240
  const ang = (v: number) => a0 + (sweep * Math.max(0, Math.min(100, v))) / 100
  const pt = (deg: number, rr: number) => [c + rr * Math.cos((deg * Math.PI) / 180), c + rr * Math.sin((deg * Math.PI) / 180)] as const
  const arc = (v0: number, v1: number, rr: number) => {
    const [x1, y1] = pt(ang(v0), rr), [x2, y2] = pt(ang(v1), rr)
    return `M${x1.toFixed(2)},${y1.toFixed(2)}A${rr},${rr} 0 ${ang(v1) - ang(v0) > 180 ? 1 : 0} 1 ${x2.toFixed(2)},${y2.toFixed(2)}`
  }
  const bands: [number, number, string][] = [[0, 35, 'var(--c-normal)'], [35, 60, 'var(--c-select)'], [60, 80, 'var(--c-caution)'], [80, 100, 'var(--c-warning)']]
  const v = critical ? 100 : value
  return (
    <svg className="gauge" viewBox={`0 0 ${size} ${size}`} width="100%" role="img" aria-label={`Risk ${critical ? 'critical' : value.toFixed(1)}, ${label}`}>
      {bands.map(([a, b, col]) => <path key={a} d={arc(a + 0.4, b - 0.4, r + size * 0.045)} stroke={col} strokeWidth={size * 0.012} fill="none" opacity={0.55} />)}
      <path d={arc(0, 100, r)} stroke="var(--c-bezel-3)" strokeWidth={size * 0.035} fill="none" />
      {v > 0.5 && <path d={arc(0, v, r)} stroke={tone} strokeWidth={size * 0.035} fill="none"
        style={{ transition: reduce ? 'none' : 'd 600ms cubic-bezier(0.16, 1, 0.3, 1), stroke 300ms' }} />}
      {Array.from({ length: 21 }, (_, i) => {
        const t = i * 5, major = t % 25 === 0
        const [x1, y1] = pt(ang(t), r - size * 0.03), [x2, y2] = pt(ang(t), r - size * (major ? 0.085 : 0.055))
        return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} stroke={major ? 'var(--c-ink-2)' : 'var(--c-ink-4)'} strokeWidth={major ? 1.4 : 0.9} />
      })}
      {[0, 25, 50, 75, 100].map((t) => { const [x, y] = pt(ang(t), r - size * 0.15); return <text key={t} x={x} y={y} className="gauge-tick" textAnchor="middle" dominantBaseline="central">{t}</text> })}
      <motion.g style={{ transformOrigin: `${c}px ${c}px`, transformBox: 'view-box' }} initial={false} animate={{ rotate: ang(v) - 270 }}
        transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 80, damping: 14 }}>
        <path d={`M${c - 2.2},${c} L${c},${c - r + size * 0.06} L${c + 2.2},${c} Z`} fill="var(--c-bone)" />
      </motion.g>
      <circle cx={c} cy={c} r={size * 0.035} fill="var(--c-bezel-3)" stroke="var(--c-ink-3)" strokeWidth={1} />
      <text x={c} y={c + size * 0.24} className="gauge-val" textAnchor="middle" dominantBaseline="central">{critical ? 'CRIT' : value.toFixed(1)}</text>
      <text x={c} y={c + size * 0.35} className="gauge-lab" textAnchor="middle" dominantBaseline="central" fill={tone}>{label}</text>
    </svg>
  )
}

export const bandTone = (R: number, critical = false) =>
  critical || R >= 80 ? { tone: 'var(--c-warning)', label: 'URGENT REVIEW' } : R >= 60 ? { tone: 'var(--c-caution)', label: 'HIGH' } : R >= 35 ? { tone: 'var(--c-select)', label: 'MONITOR' } : { tone: 'var(--c-normal)', label: 'ROUTINE' }
