import { motion } from 'framer-motion'

const STATS = [
  ['6', 'signal families fused'],
  ['≤ 3 s', 'event-to-screen target'],
  ['10', 'dispatcher workspaces'],
  ['100%', 'synthetic, sandboxed'],
]

export function Launch({ onLaunch }: { onLaunch: () => void }) {
  return (
    <section id="launch" className="section launch">
      <div className="stats">
        {STATS.map(([v, l], i) => (
          <motion.div key={l} className="stat" initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.6 }} transition={{ delay: i * 0.1 }}>
            <b className="h-display">{v}</b>
            <span>{l}</span>
          </motion.div>
        ))}
      </div>
      <motion.div className="launch-box" initial={{ opacity: 0, scale: 0.9 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true, amount: 0.5 }}>
        <h2 className="h-display h-launch">
          Step into the
          <br />
          <span className="grad-text">control room.</span>
        </h2>
        <button className="btn solid big" onClick={onLaunch}>
          Launch FleetPulse <span aria-hidden>→</span>
        </button>
        <p className="mono foot">Configure 2026 · Condense × Bosch MPS · synthetic data only · MIT</p>
      </motion.div>
    </section>
  )
}
