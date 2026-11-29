import { useMemo, useState } from 'react'
import { bandTone, Gauge } from './Gauge'

const FACTORS = [
  { k: 'D', name: 'Deadline pressure', w: 0.35, hint: 'clip((15 - slack) / 30)' },
  { k: 'H', name: 'Health anomaly', w: 0.2, hint: 'sustained temperature and vibration' },
  { k: 'E', name: 'Energy deficit', w: 0.15, hint: '(reserve - arrival SoC) / reserve' },
  { k: 'C', name: 'Congestion', w: 0.1, hint: '1 - segment / baseline speed' },
  { k: 'L', name: 'Loading uncertainty', w: 0.1, hint: 'expected bay wait / 15 min' },
  { k: 'S', name: 'Safety patterns', w: 0.1, hint: 'weighted events in 5 min / 5' },
] as const

/** Interactive version of the explainable risk formula computed inside the stream. */
export function RiskLab() {
  const [v, setV] = useState<Record<string, number>>({ D: 0.9, H: 0.2, E: 0.06, C: 0.7, L: 0.8, S: 0.4 })
  const [critical, setCritical] = useState(false)
  const R = useMemo(() => 100 * FACTORS.reduce((a, f) => a + f.w * v[f.k], 0), [v])
  const { tone, label } = bandTone(R, critical)
  return (
    <section id="risk" className="section risk">
      <div className="risk-copy">
        <h2 className="h2">Drag the world.<br />Watch R react.</h2>
        <p className="lede">
          R is an ordinal review-priority index, computed inside the stream for every active trip. Each component stays visible, so a dispatcher can
          see why a delivery ranks first. Critical faults bypass the score entirely.
        </p>
        <div className="formula">R = 100 × (0.35 D + 0.20 H + 0.15 E + 0.10 C + 0.10 L + 0.10 S)</div>
      </div>
      <div className="risk-panel">
        <div className="risk-gauge"><Gauge value={R} label={label} tone={tone} critical={critical} size={240} /></div>
        <div className="sliders">
          {FACTORS.map((f) => (
            <label key={f.k} className="slider">
              <span className="s-top">
                <b>{f.k}</b>{f.name}
                <em>{v[f.k].toFixed(2)} × {f.w.toFixed(2)} = {(v[f.k] * f.w * 100).toFixed(1)}</em>
              </span>
              <input type="range" min={0} max={1} step={0.01} value={v[f.k]} aria-label={f.name}
                onChange={(e) => setV({ ...v, [f.k]: Number(e.target.value) })} style={{ ['--p' as string]: `${v[f.k] * 100}%` }} />
              <span className="s-hint">{f.hint}</span>
            </label>
          ))}
          <label className="crit">
            <input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} />
            Inject a critical battery-temperature flag (bypasses the score)
          </label>
        </div>
      </div>
    </section>
  )
}
