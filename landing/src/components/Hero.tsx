import { ArrowRight, ArrowUpRight, Check } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { usePoll } from '../apps/api'
import { scrollToId } from '../lib/scroll'
import { bandTone, Gauge } from './Gauge'

const FACTORS: [string, string][] = [['D', 'Deadline'], ['H', 'Health'], ['E', 'Energy'], ['C', 'Congestion'], ['L', 'Loading bay'], ['S', 'Safety']]
const W0: Record<string, number> = { D: 0.35, H: 0.2, E: 0.15, C: 0.1, L: 0.1, S: 0.1 }

/** Shown only when the API is unreachable (static hosting): the canonical DL-17 case, labelled as a sample. */
const SAMPLE = {
  delivery_id: 'DL-17', vehicle_id: 'EV-07', customer: 'Synthetic grocery store, Kurla', lateness_min: 12, deadline: '2026-11-28T05:10:00Z', eta: '2026-11-28T05:22:00Z',
  risk: { R: 82, critical: false, components: { D: 0.9, H: 0.2, E: 0.06, C: 0.7, L: 0.8, S: 0.4 }, weights: W0 },
  candidates: [{ label: 'Reassign to EV-02 (handoff)', lateness_min: -2, feasible: true, constraint_checks: [{ code: 'AVAILABLE', ok: true }, { code: 'HEALTH_CLEAR', ok: true }, { code: 'RESERVE', ok: true }] }],
}

const hm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) : '--:--')

/** The proof: the highest-risk delivery in the running simulation, exactly as the control room scores it. */
function LiveInstrument() {
  const { data, error } = usePoll<any>('/api/runs/current/fleet', 4000)
  const trips: any[] = data?.trips ?? []
  const live = trips.length > 0
  const t = live ? [...trips].sort((a, b) => b.risk.R - a.risk.R)[0] : SAMPLE
  const { tone, label } = bandTone(t.risk.R, t.risk.critical)
  const w = t.risk.weights ?? W0
  const best = (t.candidates ?? []).find((c: any) => c.feasible)
  return (
    <div className="inst" aria-label="Highest-risk delivery right now">
      <header className="inst-h">
        <span>Highest-risk delivery</span>
        <span className={`annun ${live ? 'on' : error ? 'off' : ''}`}><i />{live ? 'LIVE' : 'SAMPLE'}</span>
      </header>
      <div className="inst-id">
        <b>{t.delivery_id}</b>
        <span>{t.vehicle_id}</span>
        <small>{t.customer}</small>
      </div>
      <div className="inst-main">
        <Gauge value={t.risk.R} label={label} tone={tone} critical={t.risk.critical} size={200} />
        <ul className="inst-f">
          {FACTORS.map(([k, n]) => {
            const v = t.risk.components?.[k]
            const pts = v == null ? null : Math.round(v * (w[k] ?? 0) * 100)
            const col = v == null ? 'var(--c-ink-4)' : v > 0.66 ? 'var(--c-warning)' : v > 0.33 ? 'var(--c-caution)' : 'var(--c-normal)'
            return (
              <li key={k} className={v == null ? 'na' : ''}>
                <span>{n}</span>
                <i><motion.b initial={false} animate={{ width: `${(v ?? 0) * 100}%` }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} style={{ background: col }} /></i>
                <em>{pts == null ? 'n/a' : `${pts}`}</em>
              </li>
            )
          })}
        </ul>
      </div>
      <dl className="inst-eta">
        <div><dt>Promised</dt><dd>{hm(t.deadline)}</dd></div>
        <div><dt>ETA</dt><dd className={t.lateness_min > 0 ? 'late' : ''}>{hm(t.eta)}</dd></div>
        <div><dt>Late by</dt><dd className={t.lateness_min > 0 ? 'late' : ''}>{t.lateness_min > 0 ? `${Math.round(t.lateness_min)} min` : 'on time'}</dd></div>
      </dl>
      {best && (
        <div className="inst-rec">
          <span className="inst-rec-k">Feasible fix</span>
          <b>{best.label}</b>
          <span className="inst-rec-v">{best.lateness_min > 0 ? `+${Math.round(best.lateness_min)} min` : 'on time'}</span>
          <span className="inst-checks">{(best.constraint_checks ?? []).slice(0, 4).map((c: any) => <span key={c.code} className={c.ok ? 'ok' : 'no'}><Check size={11} strokeWidth={2.5} />{c.code.replaceAll('_', ' ').toLowerCase()}</span>)}</span>
        </div>
      )}
    </div>
  )
}

export function Hero({ onLaunch }: { onLaunch: () => void }) {
  const reduce = useReducedMotion()
  const rise = (d: number) => (reduce ? {} : { initial: { opacity: 0.35, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { delay: d, duration: 0.7, ease: [0.16, 1, 0.3, 1] as const } })
  return (
    <section id="top" className="hero">
      <div className="hero-copy">
        <motion.h1 className="hero-title" {...rise(0.05)}>Every delivery<br />has a pulse.</motion.h1>
        <motion.p className="hero-sub" {...rise(0.15)}>
          FleetPulse fuses GPS, vehicle health, roads, bays and EV charge into one explainable risk per delivery, inside the stream.
        </motion.p>
        <motion.div className="hero-cta" {...rise(0.25)}>
          <button className="btn primary big" onClick={onLaunch}>Open the control room <ArrowUpRight size={17} strokeWidth={2} aria-hidden /></button>
          <button className="btn ghost big" onClick={() => scrollToId('scenario')}>Watch the DL-17 case <ArrowRight size={16} strokeWidth={2} aria-hidden /></button>
        </motion.div>
      </div>
      <motion.div className="hero-inst" {...(reduce ? {} : { initial: { opacity: 0.35, y: 24 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.3, duration: 0.8, ease: [0.16, 1, 0.3, 1] } })}>
        <LiveInstrument />
      </motion.div>
    </section>
  )
}
