import { motion } from 'motion/react'
import { useState } from 'react'
import { Mark } from './Mark'

const PARTIES = [
  { k: 'Shipper', f: 'SLA dispute evidence pack', w: 'Every delay minute is attributed to carrier, shipper or force majeure, so penalties stop being an argument.' },
  { k: 'Insurer', f: 'First-notice-of-loss packet', w: 'An impact event becomes a claim with speed trace, location and consistency checks in seconds.' },
  { k: 'OEM and dealer', f: 'Warranty check and service slot', w: 'Duty cycle and fault history separate misuse from defect; the slot is booked before the breakdown.' },
  { k: 'Charge operator', f: 'Charger slot request', w: 'When arrival SoC dips under reserve, a compatible charger slot on the route is requested.' },
  { k: 'Financier', f: 'Battery lease risk feed', w: 'State-of-health trend, fast-charge ratio and deep discharges become a continuous residual-value signal.' },
  { k: 'City', f: 'Waterlogging sensor', w: 'Fleet-wide slowdowns at known monsoon hotspots become early flood alerts for routing and civic teams.' },
  { k: 'Tax and GST', f: 'E-way bill update', w: 'A vehicle reassignment drafts the Part-B update instead of a manual portal edit.' },
  { k: 'End customer', f: 'Proactive ETA in EN, HI and KN', w: 'When risk crosses a threshold the customer gets an honest new slot before they call.' },
]

/** FleetPulse as the hub between the companies around one delivery, drawn as a calibrated bearing ring. */
export function Ecosystem() {
  const [sel, setSel] = useState(0)
  return (
    <section id="ecosystem" className="section eco">
      <div className="eco-copy">
        <h2 className="h2">One stream.<br />Eight companies do less.</h2>
        <p className="lede">
          A delivery touches shippers, insurers, OEMs, charge operators, lessors, the city and the tax system. Each re-collects the same facts by hand.
          FleetPulse turns the trip stream into ready-made evidence for all of them.
        </p>
        <motion.div key={sel} className="eco-detail" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <span className="eco-k">{PARTIES[sel].k}</span>
          <h3>{PARTIES[sel].f}</h3>
          <p>{PARTIES[sel].w}</p>
        </motion.div>
      </div>
      <div className="orbit-wrap">
        <svg className="orbit-dial" viewBox="0 0 400 400" aria-hidden>
          <circle cx="200" cy="200" r="176" />
          <circle cx="200" cy="200" r="112" className="inner" />
          {Array.from({ length: 72 }, (_, i) => {
            const a = (i / 72) * Math.PI * 2, major = i % 9 === 0
            const r1 = 176, r2 = major ? 164 : 170
            return <line key={i} x1={200 + Math.cos(a) * r1} y1={200 + Math.sin(a) * r1} x2={200 + Math.cos(a) * r2} y2={200 + Math.sin(a) * r2} className={major ? 'maj' : ''} />
          })}
          {PARTIES.map((_, i) => {
            const a = (i / PARTIES.length) * Math.PI * 2
            return <line key={`s${i}`} x1={200 + Math.cos(a) * 40} y1={200 + Math.sin(a) * 40} x2={200 + Math.cos(a) * 156} y2={200 + Math.sin(a) * 156} className={'spoke' + (i === sel ? ' on' : '')} />
          })}
        </svg>
        <div className="orbit-core"><Mark size={30} /><span>FleetPulse</span></div>
        {PARTIES.map((p, i) => {
          const a = (i / PARTIES.length) * Math.PI * 2
          return (
            <button key={p.k} className={'orbit-node' + (i === sel ? ' on' : '')} style={{ left: `${50 + Math.cos(a) * 44}%`, top: `${50 + Math.sin(a) * 44}%` }}
              onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)} onClick={() => setSel(i)} aria-pressed={i === sel}>
              {p.k}
            </button>
          )
        })}
      </div>
    </section>
  )
}
