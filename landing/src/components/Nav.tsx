import { ArrowUpRight } from 'lucide-react'
import { useMotionValueEvent, useScroll } from 'motion/react'
import { useState } from 'react'
import { scrollToId } from '../lib/scroll'
import { Mark } from './Mark'

const LINKS = [
  ['problem', 'Problem'],
  ['pipeline', 'Pipeline'],
  ['risk', 'Risk model'],
  ['scenario', 'Live case'],
  ['ecosystem', 'Ecosystem'],
] as const

export function Nav({ onLaunch }: { onLaunch: () => void }) {
  const { scrollY } = useScroll()
  const [solid, setSolid] = useState(false)
  useMotionValueEvent(scrollY, 'change', (y) => setSolid(y > 24))
  return (
    <header className={`nav ${solid ? 'solid' : ''}`}>
      <a className="nav-logo" href="#top" onClick={(e) => (e.preventDefault(), scrollTo({ top: 0 }))}>
        <Mark size={22} />
        FleetPulse
      </a>
      <nav aria-label="Sections">
        {LINKS.map(([id, label]) => (
          <button key={id} className="nav-link" onClick={() => scrollToId(id)}>
            {label}
          </button>
        ))}
      </nav>
      <button className="btn primary nav-cta" onClick={onLaunch}>
        Open the control room <ArrowUpRight size={16} strokeWidth={2} aria-hidden />
      </button>
    </header>
  )
}
