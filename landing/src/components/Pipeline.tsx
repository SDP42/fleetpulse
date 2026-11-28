import { motion, useScroll, useTransform } from 'framer-motion'
import { useRef } from 'react'

const STAGES = [
  { n: '00', t: 'Synthetic sources', d: 'Seeded generator emits GPS, CAN health, EV, plans, bays, chargers and roads — keyed per vehicle.', tag: 'generator/' },
  { n: '01', t: 'Kafka input topics', d: 'P.raw.vehicle · P.raw.ops · P.raw.infra on the Condense-managed cluster.', tag: '3 topics' },
  { n: 'A–B', t: 'Ingest · validate', d: 'Schema, units, bounds and UTC checks. Invalid events go to a sanitized dead-letter stream.', tag: 'Condense' },
  { n: 'C–D', t: 'Enrich · correlate', d: 'Join vehicle profiles, road graph and zone rules; event-time windows fuse signals into one trip state.', tag: 'Condense' },
  { n: 'E', t: 'Predict · constrain', d: 'ETA interval, arrival SoC, six-factor risk R, hard constraints, ranked feasible actions.', tag: 'Condense' },
  { n: 'F', t: 'Route · observe', d: 'P.state · P.alerts · P.rejected, with lineage back to every parent event.', tag: '3 topics' },
  { n: '02', t: 'Dispatcher loop', d: 'FastAPI projection + WebSocket → control room. Decisions flow back as new events.', tag: 'human review' },
]

/** Pinned section that scrolls horizontally through the pipeline stages. */
export function Pipeline() {
  const ref = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const x = useTransform(scrollYProgress, [0, 1], ['0%', '-72%'])
  const fill = useTransform(scrollYProgress, [0, 1], ['0%', '100%'])
  return (
    <section id="pipeline" ref={ref} className="pipeline">
      <div className="sticky">
        <div className="pipe-head">
          <div className="eyebrow">How it flows</div>
          <h2 className="h-display h2">
            Sources → Kafka → <span className="grad-text">Condense</span> → Decision
          </h2>
        </div>
        <motion.div className="pipe-track" style={{ x }}>
          {STAGES.map((s, i) => (
            <div key={s.n} className={'stage-card glass' + (s.tag === 'Condense' ? ' is-condense' : '')}>
              <div className="stage-n mono">{s.n}</div>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
              <span className="stage-tag mono">{s.tag}</span>
              {i < STAGES.length - 1 && (
                <div className="packet-lane">
                  <i style={{ animationDelay: `${i * 0.3}s` }} />
                  <i style={{ animationDelay: `${i * 0.3 + 0.7}s` }} />
                </div>
              )}
            </div>
          ))}
        </motion.div>
        <div className="pipe-progress">
          <motion.span style={{ width: fill }} />
        </div>
      </div>
    </section>
  )
}
