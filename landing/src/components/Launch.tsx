import { ArrowUpRight } from 'lucide-react'
import { motion } from 'motion/react'
import { Mark } from './Mark'

const SPEC: [string, string][] = [
  ['Signal families fused', '6'],
  ['Ingest to projection, p95', '≈ 11 ms'],
  ['ETA error on the simulator, rules to ML', '4.4 → 3.4 min'],
  ['Data', 'synthetic, sandboxed'],
]

export function Launch({ onLaunch }: { onLaunch: () => void }) {
  return (
    <section id="launch" className="section launch">
      <motion.div className="launch-box" initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.5 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
        <h2 className="h-launch">Step into the<br />control room.</h2>
        <button className="btn primary big" onClick={onLaunch}>
          Open the control room <ArrowUpRight size={17} strokeWidth={2} aria-hidden />
        </button>
        <dl className="spec">
          {SPEC.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </motion.div>
      <footer className="foot">
        <span><Mark size={16} /> FleetPulse</span>
        <span>Configure 2026, Condense × Bosch MPS. Synthetic data only. MIT licence.</span>
      </footer>
    </section>
  )
}
