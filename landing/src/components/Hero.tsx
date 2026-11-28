import { motion, useScroll, useTransform } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

const WORDS = ['Every', 'delivery', 'has', 'a', 'pulse.']

const SAMPLE = [
  ['vehicle.gps', 'EV-07', 'speed 24 km/h · SEG-12'],
  ['vehicle.ev', 'EV-07', 'soc 22% · 32°C'],
  ['road.status', 'SEG-12', 'mean 14 / base 38 km/h'],
  ['zone.status', 'Z-1', 'occupied · wait 12 min'],
  ['vehicle.health', 'V-03', 'coolant 108°C ⚠'],
  ['charger.status', 'STN-A', 'queue 3 · 150 kW'],
  ['driving.event', 'EV-07', 'harsh_brake 0.62'],
  ['delivery.plan', 'DL-17', 'due 10:40 IST'],
]

/** Live-looking event ticker: the raw Kafka input the pipeline reacts to. */
function Ticker() {
  const [rows, setRows] = useState(() => SAMPLE.slice(0, 4).map((r, i) => ({ r, id: i })))
  useEffect(() => {
    let k = 4
    const id = setInterval(() => {
      setRows((prev) => [{ r: SAMPLE[k % SAMPLE.length], id: k++ }, ...prev].slice(0, 5))
    }, 1100)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="ticker glass">
      <div className="ticker-head mono">
        <span className="live-dot" /> raw.* topics · live
      </div>
      {rows.map(({ r, id }) => (
        <motion.div key={id} className="ticker-row mono" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
          <span className="t-type">{r[0]}</span>
          <span className="t-id">{r[1]}</span>
          <span className="t-val">{r[2]}</span>
        </motion.div>
      ))}
    </div>
  )
}

export function Hero({ ready }: { ready: boolean }) {
  const ref = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.6])
  const opacity = useTransform(scrollYProgress, [0, 0.7], [1, 0])
  const blur = useTransform(scrollYProgress, [0, 0.7], ['blur(0px)', 'blur(12px)'])
  return (
    <section id="top" ref={ref} className="section hero">
      <motion.div className="hero-inner" style={{ scale, opacity, filter: blur }}>
        <motion.div
          className="eyebrow"
          initial={{ opacity: 0, y: 20 }}
          animate={ready ? { opacity: 1, y: 0 } : {}}
          transition={{ delay: 0.2 }}
        >
          Real-time fleet disruption intelligence · built on Condense
        </motion.div>
        <h1 className="h-display hero-title">
          {WORDS.map((w, i) => (
            <span key={i} className="word-mask">
              <motion.span
                className={i === 4 ? 'grad-text' : ''}
                initial={{ y: '110%', rotate: 6 }}
                animate={ready ? { y: '0%', rotate: 0 } : {}}
                transition={{ delay: 0.3 + i * 0.08, duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}
              >
                {w}
              </motion.span>
            </span>
          ))}
        </h1>
        <motion.p
          className="hero-sub"
          initial={{ opacity: 0 }}
          animate={ready ? { opacity: 1 } : {}}
          transition={{ delay: 1 }}
        >
          FleetPulse fuses GPS, CAN health, road speed, loading bays, EV charge and driving behaviour into one
          explainable risk score per delivery, and puts the next best recovery action in front of the dispatcher
          <em> before</em> the promise breaks.
        </motion.p>
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 40 }} animate={ready ? { opacity: 1, y: 0 } : {}} transition={{ delay: 1.2 }}>
        <Ticker />
      </motion.div>
      <div className="scroll-hint mono">
        <span>scroll to fly in</span>
        <i />
      </div>
    </section>
  )
}
