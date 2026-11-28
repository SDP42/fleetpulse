import { Cpu, Database, Radio, UserCheck } from 'lucide-react'
import { motion, useScroll, useTransform } from 'motion/react'
import { useRef, type ReactNode } from 'react'

// The real stage letters (A-F) are what the transform reports in pipeline.metrics; the ends of the chain get icons.
const STAGES: { id: ReactNode; t: string; d: string; tag: string; condense?: boolean }[] = [
  { id: <Radio size={18} strokeWidth={1.75} />, t: 'Synthetic sources', d: 'A seeded generator emits GPS, CAN health, EV, plans, bays, chargers and roads, keyed per vehicle.', tag: 'generator' },
  { id: <Database size={18} strokeWidth={1.75} />, t: 'Kafka input topics', d: 'raw.vehicle, raw.ops, raw.infra and raw.context on the Condense-managed cluster.', tag: '4 topics' },
  { id: 'A B', t: 'Ingest and validate', d: 'Schema, units, bounds and UTC checks. Invalid events go to a sanitised dead-letter stream.', tag: 'Condense', condense: true },
  { id: 'C D', t: 'Enrich and correlate', d: 'Join vehicle profiles, the road graph and zone rules; event-time windows fuse signals into one trip state.', tag: 'Condense', condense: true },
  { id: 'E', t: 'Predict and constrain', d: 'ETA interval, arrival SoC, six-factor risk R, hard constraints and ranked feasible actions.', tag: 'Condense', condense: true },
  { id: 'F', t: 'Route and observe', d: 'state, alerts, workflow and rejected topics, with lineage back to every parent event.', tag: '5 topics', condense: true },
  { id: <UserCheck size={18} strokeWidth={1.75} />, t: 'Dispatcher loop', d: 'FastAPI projection and WebSocket into the control room. Decisions flow back as new events.', tag: 'human review' },
]

/** Pinned section that scrolls horizontally through the pipeline stages. */
export function Pipeline() {
  const ref = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const x = useTransform(scrollYProgress, [0, 1], ['0%', '-62%'])
  const fill = useTransform(scrollYProgress, [0, 1], ['0%', '100%'])
  return (
    <section id="pipeline" ref={ref} className="pipeline">
      <div className="sticky">
        <div className="pipe-head">
          <h2 className="h2">From raw signal<br />to one decision</h2>
          <p className="lede">Stages A to F run inside the Condense transform, not in the app backend. <Cpu size={14} strokeWidth={2} aria-hidden /> marks where.</p>
        </div>
        <motion.ol className="pipe-track" style={{ x }}>
          {STAGES.map((s) => (
            <li key={s.t} className={'stage-card' + (s.condense ? ' is-condense' : '')}>
              <div className="stage-id">{s.id}</div>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
              <span className="stage-tag">{s.condense && <Cpu size={12} strokeWidth={2} aria-hidden />}{s.tag}</span>
            </li>
          ))}
        </motion.ol>
        <div className="pipe-progress" aria-hidden>
          <motion.span style={{ width: fill }} />
        </div>
      </div>
    </section>
  )
}
