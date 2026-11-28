import { motion } from 'framer-motion'
import { scrollToId } from '../lib/scroll'

const LINKS = [
  ['problem', 'Problem'],
  ['pipeline', 'Pipeline'],
  ['risk', 'Risk lab'],
  ['scenario', 'Live case'],
  ['ecosystem', 'Ecosystem'],
] as const

export function Nav({ onLaunch }: { onLaunch: () => void }) {
  return (
    <motion.header
      className="nav"
      initial={{ y: -80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: 0.4, duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <a className="nav-logo" href="#top" onClick={(e) => (e.preventDefault(), scrollTo({ top: 0 }))}>
        <svg viewBox="0 0 40 40" width="26" height="26">
          <path d="M5 29l12-18h7L12 29zm13 0l12-18h7L25 29z" fill="#65e8cb" />
        </svg>
        FleetPulse
      </a>
      <nav>
        {LINKS.map(([id, label]) => (
          <button key={id} className="nav-link" onClick={() => scrollToId(id)}>
            {label}
          </button>
        ))}
      </nav>
      <button className="btn solid nav-cta" onClick={onLaunch}>
        Control room <span aria-hidden>↗</span>
      </button>
    </motion.header>
  )
}
