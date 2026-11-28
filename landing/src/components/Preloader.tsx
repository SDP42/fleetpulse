import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'

const LINES = ['connecting to stream', 'ingesting raw.vehicle', 'normalizing telemetry', 'correlating trips', 'scoring delivery risk']

/** Boot sequence: a counter that mimics the pipeline warming up, then lifts like a curtain. */
export function Preloader({ onDone }: { onDone: () => void }) {
  const [n, setN] = useState(0)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    let v = 0
    const id = setInterval(() => {
      v = Math.min(100, v + Math.ceil(Math.random() * 7))
      setN(v)
      if (v >= 100) {
        clearInterval(id)
        setTimeout(() => {
          setGone(true)
          onDone()
        }, 450)
      }
    }, 55)
    return () => clearInterval(id)
  }, [onDone])
  return (
    <AnimatePresence>
      {!gone && (
        <motion.div
          className="preloader"
          exit={{ clipPath: 'inset(0 0 100% 0)' }}
          transition={{ duration: 1.1, ease: [0.76, 0, 0.24, 1] }}
        >
          <div className="pl-logo">
            <svg viewBox="0 0 40 40" width="46" height="46">
              <path d="M5 29l12-18h7L12 29zm13 0l12-18h7L25 29z" fill="#65e8cb" />
            </svg>
            <span>FleetPulse</span>
          </div>
          <div className="pl-count mono">{String(n).padStart(3, '0')}</div>
          <div className="pl-line mono">› {LINES[Math.min(LINES.length - 1, Math.floor(n / 21))]}…</div>
          <div className="pl-bar">
            <span style={{ transform: `scaleX(${n / 100})` }} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
