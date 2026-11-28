import { motion } from 'framer-motion'
import { useState } from 'react'

const PARTIES = [
  { k: 'Shipper', f: 'SLA dispute evidence pack', w: 'No more penalty arguments — an agent attributes every delay minute to carrier, shipper or force majeure.' },
  { k: 'Insurer', f: 'Auto-FNOL packet', w: 'Impact event → claim with speed trace, location and consistency checks in seconds, not adjuster visits.' },
  { k: 'OEM / Dealer', f: 'Warranty validator + slot booker', w: 'Duty-cycle and fault history decide misuse vs defect; service slots are booked before the breakdown.' },
  { k: 'Charge operator', f: 'Slot negotiator agent', w: 'When arrival SoC dips under reserve, an agent negotiates a compatible charger slot on the route.' },
  { k: 'Financier', f: 'Battery lease risk feed', w: 'SoH trend, fast-charge ratio and deep discharges become a continuous residual-value signal.' },
  { k: 'City', f: 'Waterlogging crowd-sensor', w: 'Fleet-wide slowdowns at known monsoon hotspots become early flood alerts for routing and civic teams.' },
  { k: 'Tax / GST', f: 'E-way bill auto-switch', w: 'A vehicle reassignment drafts the Part-B update instantly instead of a manual portal edit.' },
  { k: 'End customer', f: 'Proactive ETA in EN / HI / KN', w: 'Risk crosses a threshold → customer gets an honest new slot before they call.' },
]

/** Orbiting partner nodes: FleetPulse as the real-time hub between the companies around a delivery. */
export function Ecosystem() {
  const [sel, setSel] = useState(0)
  return (
    <section id="ecosystem" className="section eco">
      <div className="eco-copy">
        <div className="eyebrow">Beyond one dispatcher</div>
        <h2 className="h-display h2">
          One stream.
          <br />
          <span className="grad-text">Eight companies</span> do less.
        </h2>
        <p className="lede">
          A delivery touches shippers, insurers, OEMs, charge operators, lessors, the city and the tax system. Each
          re-collects the same facts by hand. FleetPulse turns the trip stream into ready-made evidence for all of them.
        </p>
        <motion.div key={sel} className="eco-detail glass" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
          <div className="mono eco-k">{PARTIES[sel].k}</div>
          <h3>{PARTIES[sel].f}</h3>
          <p>{PARTIES[sel].w}</p>
        </motion.div>
      </div>
      <div className="orbit-wrap">
        <div className="orbit-core">
          <svg viewBox="0 0 40 40" width="54" height="54">
            <path d="M5 29l12-18h7L12 29zm13 0l12-18h7L25 29z" fill="#03080f" />
          </svg>
          <span>FleetPulse</span>
        </div>
        <div className="orbit-ring r1" />
        <div className="orbit-ring r2" />
        <div className="orbit">
          {PARTIES.map((p, i) => {
            const a = (i / PARTIES.length) * Math.PI * 2
            return (
              <button
                key={p.k}
                className={'orbit-node' + (i === sel ? ' on' : '')}
                style={{ left: `${50 + Math.cos(a) * 44}%`, top: `${50 + Math.sin(a) * 44}%` }}
                onMouseEnter={() => setSel(i)}
                onFocus={() => setSel(i)}
                onClick={() => setSel(i)}
              >
                <span>{p.k}</span>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
