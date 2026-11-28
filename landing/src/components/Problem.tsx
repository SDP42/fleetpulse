import { motion, useScroll, useTransform, type MotionValue } from 'framer-motion'
import { useRef } from 'react'

const SIGNALS = [
  { k: 'GPS', v: 'Speed drops to 24 km/h', c: '#65e8cb', x: -38, y: -28 },
  { k: 'CAN health', v: 'Coolant 108 °C on V-03', c: '#ff5d6c', x: 34, y: -32 },
  { k: 'Road', v: 'SEG-12 at 37% of baseline', c: '#ffb547', x: -44, y: 18 },
  { k: 'Loading bay', v: 'Z-1 occupied, +12 min', c: '#ffb547', x: 40, y: 22 },
  { k: 'EV energy', v: 'Arrival SoC 9.4% < 10% reserve', c: '#ff5d6c', x: -12, y: 38 },
  { k: 'Safety', v: '3 harsh-brake events / 5 min', c: '#65e8cb', x: 14, y: -44 },
]

function Card({ s, p, i }: { s: (typeof SIGNALS)[number]; p: MotionValue<number>; i: number }) {
  const x = useTransform(p, [0, 0.55], [`${s.x}vw`, '0vw'])
  const y = useTransform(p, [0, 0.55], [`${s.y}vh`, `${(i - 2.5) * 5.2}vh`])
  const rot = useTransform(p, [0, 0.55], [s.x / 3, 0])
  const scale = useTransform(p, [0.5, 0.7], [1, 0.82])
  const opacity = useTransform(p, [0.55, 0.72], [1, 0.12])
  return (
    <motion.div className="signal glass" style={{ x, y, rotate: rot, scale, opacity, borderColor: s.c + '55' }}>
      <span className="sig-k mono" style={{ color: s.c }}>
        {s.k}
      </span>
      <span className="sig-v">{s.v}</span>
    </motion.div>
  )
}

/** Six disconnected alerts drift in from the edges and fuse into one decision as you scroll. */
export function Problem() {
  const ref = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const coreScale = useTransform(scrollYProgress, [0.5, 0.75], [0, 1])
  const coreOpacity = useTransform(scrollYProgress, [0.5, 0.65], [0, 1])
  const headOpacity = useTransform(scrollYProgress, [0, 0.15, 0.45, 0.55], [0, 1, 1, 0.15])
  return (
    <section id="problem" ref={ref} className="problem">
      <div className="sticky">
        <motion.div className="problem-head" style={{ opacity: headOpacity }}>
          <div className="eyebrow">The dispatcher's problem</div>
          <h2 className="h-display h2">
            Six alerts.
            <br />
            Zero <span className="grad-text">decisions</span>.
          </h2>
          <p className="lede">
            Each system shouts about its own symptom. None of them says which delivery will actually miss its promise
            — or what to do about it.
          </p>
        </motion.div>
        <div className="signal-field">
          {SIGNALS.map((s, i) => (
            <Card key={s.k} s={s} p={scrollYProgress} i={i} />
          ))}
        </div>
        <motion.div className="fusion glass" style={{ scale: coreScale, opacity: coreOpacity }}>
          <div className="mono fusion-k">DL-17 · TR-09 · EV-07</div>
          <div className="fusion-big">
            12 min <span>late</span>
          </div>
          <div className="fusion-codes mono">ROAD_DELAY · BAY_WAIT · LOW_RESERVE</div>
          <div className="fusion-act">→ Review reassignment to EV-02 · ETA 10:38</div>
        </motion.div>
      </div>
    </section>
  )
}
