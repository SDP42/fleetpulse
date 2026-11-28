import { motion, useMotionValueEvent, useScroll } from 'framer-motion'
import { useRef, useState } from 'react'

const STEPS = [
  { t: '10:00', h: 'Baseline', d: 'EV-07 · DL-17 due 10:40. Travel 25 + service 5 → ETA 10:30, slack +10 min. Arrival SoC already 9.4% — below the 10% reserve.', eta: 30, soc: 9.4, r: 31, tag: 'LOW_RESERVE' },
  { t: '10:01', h: 'Road slows', d: 'Three synthetic vans crawl on SEG-12. Congestion C rises, travel becomes 35 min. A braking cluster adds safety evidence.', eta: 40, soc: 9.4, r: 44, tag: 'ROAD_DELAY' },
  { t: '10:02', h: 'Bay Z-1 fills', d: 'Loading zone Z-1 occupied, 12 min expected wait. ETA becomes 10:52 — 12 minutes late. Z-2 proposed, pending version check.', eta: 52, soc: 9.4, r: 55, tag: 'BAY_WAIT' },
  { t: '10:03', h: 'Charger scan', d: 'Station A has a 20-min queue; Station B is compatible and free. Detour stays above reserve — an estimate, not a booking.', eta: 52, soc: 9.4, r: 55, tag: 'CHARGE_OPTION' },
  { t: '10:04', h: 'Health guard', d: 'EV-07 reports a battery-temperature warning. Backup V-03 has persistent heat/vibration anomalies, so it is excluded.', eta: 52, soc: 9.4, r: 82, tag: 'CRITICAL_FLAG' },
  { t: '10:05', h: 'Recommendation', d: 'Review handoff to healthy EV-02 (70% SoC): handoff 5 + travel 25 + bay 3 + service 5 → 10:38. On time.', eta: 38, soc: 62, r: 82, tag: 'REASSIGN' },
  { t: '10:06', h: 'Dispatcher accepts', d: 'Decision flows back through Kafka and Condense. Trip state recomputes; one audit entry; alert resolves.', eta: 38, soc: 62, r: 24, tag: 'RESOLVED' },
]

/** Sticky, scroll-scrubbed replay of the canonical S1 scenario. */
export function Scenario() {
  const ref = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const [i, setI] = useState(0)
  useMotionValueEvent(scrollYProgress, 'change', (p) => setI(Math.min(STEPS.length - 1, Math.floor(p * STEPS.length))))
  const s = STEPS[i]
  const late = s.eta - 40
  return (
    <section id="scenario" ref={ref} className="scenario">
      <div className="sticky scen-grid">
        <div>
          <div className="eyebrow">One trip · seven minutes · every module</div>
          <h2 className="h-display h2">
            The <span className="grad-text">DL-17</span> case
          </h2>
          <ol className="scen-rail">
            {STEPS.map((st, k) => (
              <li key={st.t} className={k === i ? 'on' : k < i ? 'past' : ''}>
                <span className="mono">{st.t} IST</span>
                {st.h}
              </li>
            ))}
          </ol>
        </div>
        <motion.div key={i} className="scen-card glass" initial={{ opacity: 0, y: 30, rotateX: 12 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ duration: 0.5 }}>
          <div className="scen-top mono">
            <span>{s.t} IST</span>
            <span className={'chip ' + (s.tag === 'RESOLVED' || s.tag === 'REASSIGN' ? 'ok' : 'warn')}>{s.tag}</span>
          </div>
          <h3>{s.h}</h3>
          <p>{s.d}</p>
          <div className="scen-metrics">
            <div>
              <small>Completion ETA</small>
              <b className={late > 0 ? 'bad' : 'good'}>10:{String(s.eta).padStart(2, '0')}</b>
              <em className="mono">{late > 0 ? `+${late} min` : `${late} min`}</em>
            </div>
            <div>
              <small>Arrival SoC</small>
              <b className={s.soc < 10 ? 'bad' : 'good'}>{s.soc}%</b>
              <em className="mono">reserve 10%</em>
            </div>
            <div>
              <small>Risk R</small>
              <b className={s.r >= 60 ? 'bad' : 'good'}>{s.r}</b>
              <em className="mono">{s.r >= 80 ? 'urgent' : s.r >= 60 ? 'high' : s.r >= 35 ? 'monitor' : 'routine'}</em>
            </div>
          </div>
          <div className="deadline">
            <span>Promise 10:40</span>
            <div className="dl-bar">
              <motion.i animate={{ width: `${Math.min(100, (s.eta / 60) * 100)}%` }} className={late > 0 ? 'bad' : 'good'} />
              <b style={{ left: `${(40 / 60) * 100}%` }} />
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
