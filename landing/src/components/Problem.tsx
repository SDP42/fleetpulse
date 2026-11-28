import { motion, useScroll, useTransform, type MotionValue } from 'motion/react'
import { useRef } from 'react'

// Each alert carries its EICAS role: amber caution, red warning, white information.
const SIGNALS = [
  { k: 'GPS', v: 'Speed drops to 24 km/h', c: 'var(--c-bone)', x: -38, y: -28 },
  { k: 'CAN health', v: 'Coolant 108 °C on V-03', c: 'var(--c-warning)', x: 34, y: -32 },
  { k: 'Road', v: 'SEG-12 at 37 % of baseline', c: 'var(--c-caution)', x: -44, y: 18 },
  { k: 'Loading bay', v: 'Z-1 occupied, +12 min', c: 'var(--c-caution)', x: 40, y: 22 },
  { k: 'EV energy', v: 'Arrival SoC 9.4 %, reserve 10 %', c: 'var(--c-warning)', x: -12, y: 38 },
  { k: 'Safety', v: '3 harsh-brake events in 5 min', c: 'var(--c-bone)', x: 14, y: -44 },
]

function Card({ s, p, i }: { s: (typeof SIGNALS)[number]; p: MotionValue<number>; i: number }) {
  const x = useTransform(p, [0, 0.55], [`${s.x}vw`, '0vw'])
  const y = useTransform(p, [0, 0.55], [`${s.y}vh`, `${(i - 2.5) * 5.4}vh`])
  const scale = useTransform(p, [0.5, 0.7], [1, 0.84])
  const opacity = useTransform(p, [0.55, 0.72], [1, 0.1])
  return (
    <motion.div className="signal" style={{ x, y, scale, opacity, ['--c' as string]: s.c }}>
      <span className="sig-k">{s.k}</span>
      <span className="sig-v">{s.v}</span>
    </motion.div>
  )
}

/** Six disconnected alerts drift in from the edges and fuse into one decision as you scroll. */
export function Problem() {
  const ref = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const coreScale = useTransform(scrollYProgress, [0.5, 0.75], [0.9, 1])
  const coreOpacity = useTransform(scrollYProgress, [0.5, 0.65], [0, 1])
  const headOpacity = useTransform(scrollYProgress, [0, 0.15, 0.45, 0.55], [0, 1, 1, 0.12])
  return (
    <section id="problem" ref={ref} className="problem">
      <div className="sticky">
        <motion.div className="problem-head" style={{ opacity: headOpacity }}>
          <h2 className="h2">Six alerts.<br />Zero decisions.</h2>
          <p className="lede">Each system reports its own symptom. None of them says which delivery will miss its promise, or what to do about it.</p>
        </motion.div>
        <div className="signal-field">
          {SIGNALS.map((s, i) => <Card key={s.k} s={s} p={scrollYProgress} i={i} />)}
        </div>
        <motion.div className="fusion" style={{ scale: coreScale, opacity: coreOpacity }}>
          <div className="fusion-k">DL-17 <span>TR-09</span> <span>EV-07</span></div>
          <div className="fusion-big">12 min <span>late</span></div>
          <div className="fusion-codes"><i>ROAD_DELAY</i><i>BAY_WAIT</i><i>LOW_RESERVE</i></div>
          <div className="fusion-act">Review reassignment to EV-02, ETA 10:38</div>
        </motion.div>
      </div>
    </section>
  )
}
