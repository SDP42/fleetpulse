import { motion } from 'framer-motion'
import { useMemo, useState } from 'react'

const FACTORS = [
  { k: 'D', name: 'Deadline pressure', w: 0.35, hint: 'clip((15 − slack)/30)' },
  { k: 'H', name: 'Health anomaly', w: 0.2, hint: 'sustained temp + vibration' },
  { k: 'E', name: 'Energy deficit', w: 0.15, hint: '(reserve − arrival SoC)/reserve' },
  { k: 'C', name: 'Congestion', w: 0.1, hint: '1 − segment / baseline speed' },
  { k: 'L', name: 'Loading uncertainty', w: 0.1, hint: 'expected bay wait / 15 min' },
  { k: 'S', name: 'Safety patterns', w: 0.1, hint: 'weighted events in 5 min / 5' },
] as const

const BANDS = [
  { max: 35, label: 'Routine', c: '#65e8cb' },
  { max: 60, label: 'Monitor', c: '#9fd8ff' },
  { max: 80, label: 'High', c: '#ffb547' },
  { max: 101, label: 'Urgent review', c: '#ff5d6c' },
]

/** Interactive version of the explainable risk formula from the solution concept. */
export function RiskLab() {
  const [v, setV] = useState<Record<string, number>>({ D: 0.9, H: 0.2, E: 0.06, C: 0.7, L: 0.8, S: 0.4 })
  const [critical, setCritical] = useState(false)
  const R = useMemo(() => 100 * FACTORS.reduce((a, f) => a + f.w * v[f.k], 0), [v])
  const band = critical ? BANDS[3] : BANDS.find((b) => R < b.max)!
  const arc = 2 * Math.PI * 88
  return (
    <section id="risk" className="section risk">
      <div className="risk-copy">
        <div className="eyebrow">Explainable, not a black box</div>
        <h2 className="h-display h2">
          Drag the world.
          <br />
          Watch <span className="grad-text">R</span> react.
        </h2>
        <p className="lede">
          R is an ordinal review-priority index, computed inside the stream for every active trip. Each component stays
          visible, so a dispatcher can see <em>why</em> a delivery is ranked first. Critical faults bypass the score
          entirely.
        </p>
        <div className="formula mono">R = 100 × (0.35D + 0.20H + 0.15E + 0.10C + 0.10L + 0.10S)</div>
      </div>
      <div className="risk-panel glass">
        <div className="gauge">
          <svg viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="88" className="g-bg" />
            <motion.circle
              cx="100"
              cy="100"
              r="88"
              className="g-fg"
              stroke={band.c}
              strokeDasharray={arc}
              animate={{ strokeDashoffset: arc * (1 - (critical ? 1 : R / 100)) }}
              transition={{ type: 'spring', stiffness: 80, damping: 16 }}
            />
          </svg>
          <div className="gauge-val">
            <motion.span key={Math.round(R)} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
              {critical ? '!!' : R.toFixed(1)}
            </motion.span>
            <small style={{ color: band.c }}>{band.label}</small>
          </div>
        </div>
        <div className="sliders">
          {FACTORS.map((f) => (
            <label key={f.k} className="slider" data-hot>
              <span className="s-top">
                <b className="mono">{f.k}</b> {f.name}
                <em className="mono">
                  {v[f.k].toFixed(2)} × {f.w}
                </em>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={v[f.k]}
                onChange={(e) => setV({ ...v, [f.k]: Number(e.target.value) })}
                style={{ ['--p' as string]: `${v[f.k] * 100}%` }}
              />
              <span className="s-hint mono">{f.hint}</span>
            </label>
          ))}
          <label className="crit" data-hot>
            <input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} />
            Inject critical battery-temperature flag (bypasses score)
          </label>
        </div>
      </div>
    </section>
  )
}
