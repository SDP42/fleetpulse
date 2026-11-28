import { motion, useMotionValueEvent, useScroll } from 'motion/react'
import { useRef, useState } from 'react'

const STEPS = [
  { t: '10:00', h: 'Baseline', d: 'EV-07 carries DL-17, due 10:40. Travel 25 and service 5 give an ETA of 10:30 with 10 min slack. Arrival SoC is already 9.4 %, below the 10 % reserve.', eta: 30, soc: 9.4, r: 31, tag: 'LOW_RESERVE' },
  { t: '10:01', h: 'Road slows', d: 'Three synthetic vans crawl on SEG-12. Congestion C rises and travel becomes 35 min. A braking cluster adds safety evidence.', eta: 40, soc: 9.4, r: 44, tag: 'ROAD_DELAY' },
  { t: '10:02', h: 'Bay Z-1 fills', d: 'Loading zone Z-1 is occupied with a 12 min expected wait. ETA becomes 10:52, 12 minutes late. Z-2 is proposed, pending a version check.', eta: 52, soc: 9.4, r: 55, tag: 'BAY_WAIT' },
  { t: '10:03', h: 'Charger scan', d: 'Station A has a 20 min queue; Station B is compatible and free. The detour stays above reserve. This is an estimate, not a booking.', eta: 52, soc: 9.4, r: 55, tag: 'CHARGE_OPTION' },
  { t: '10:04', h: 'Health guard', d: 'EV-07 reports a battery-temperature warning. Backup V-03 has persistent heat and vibration anomalies, so it is excluded.', eta: 52, soc: 9.4, r: 82, tag: 'CRITICAL_FLAG' },
  { t: '10:05', h: 'Recommendation', d: 'Review a handoff to healthy EV-02 at 70 % SoC: handoff 5, travel 25, bay 3, service 5, arriving 10:38. On time.', eta: 38, soc: 62, r: 82, tag: 'REASSIGN' },
  { t: '10:06', h: 'Dispatcher accepts', d: 'The decision flows back through Kafka and Condense. Trip state recomputes, one audit entry is written and the alert resolves.', eta: 38, soc: 62, r: 24, tag: 'RESOLVED' },
]

/** Sticky, scroll-scrubbed replay of the canonical S1 scenario. */
export function Scenario() {
  const ref = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const [i, setI] = useState(0)
  useMotionValueEvent(scrollYProgress, 'change', (p) => setI(Math.min(STEPS.length - 1, Math.floor(p * STEPS.length))))
  const s = STEPS[i]
  const late = s.eta - 40
  const ok = s.tag === 'RESOLVED' || s.tag === 'REASSIGN'
  return (
    <section id="scenario" ref={ref} className="scenario">
      <div className="sticky scen-grid">
        <div>
          <h2 className="h2">The DL-17 case</h2>
          <p className="lede">One trip, seven minutes, every module. Scroll to step through it.</p>
          <ol className="scen-rail">
            {STEPS.map((st, k) => (
              <li key={st.t} className={k === i ? 'on' : k < i ? 'past' : ''}>
                <span>{st.t}</span>
                {st.h}
              </li>
            ))}
          </ol>
        </div>
        <motion.div key={i} className="scen-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}>
          <div className="scen-top">
            <span>{s.t} IST</span>
            <span className={'tag ' + (ok ? 'ok' : s.tag === 'CRITICAL_FLAG' ? 'crit' : 'warn')}>{s.tag}</span>
          </div>
          <h3>{s.h}</h3>
          <p>{s.d}</p>
          <div className="scen-metrics">
            <div>
              <small>Completion ETA</small>
              <b className={late > 0 ? 'bad' : 'good'}>10:{String(s.eta).padStart(2, '0')}</b>
              <em>{late > 0 ? `+${late} min` : `${late} min`}</em>
            </div>
            <div>
              <small>Arrival SoC</small>
              <b className={s.soc < 10 ? 'bad' : 'good'}>{s.soc} %</b>
              <em>reserve 10 %</em>
            </div>
            <div>
              <small>Risk R</small>
              <b className={s.r >= 80 ? 'bad' : s.r >= 60 ? 'warn' : 'good'}>{s.r}</b>
              <em>{s.r >= 80 ? 'urgent' : s.r >= 60 ? 'high' : s.r >= 35 ? 'monitor' : 'routine'}</em>
            </div>
          </div>
          <div className="deadline">
            <span>Promise 10:40</span>
            <div className="dl-bar">
              <motion.i animate={{ width: `${Math.min(100, (s.eta / 60) * 100)}%` }} transition={{ type: 'spring', stiffness: 110, damping: 20 }} className={late > 0 ? 'bad' : 'good'} />
              <b style={{ left: `${(40 / 60) * 100}%` }} />
            </div>
            <span className="dl-scale"><i>10:00</i><i>10:20</i><i>10:40</i><i>11:00</i></span>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
