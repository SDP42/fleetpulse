// Impact Scorecard: outcomes of this run's decisions, summed from ledger records (measured on the simulator).
import { usePoll } from './api'

export function ImpactStrip({ compact = false }: { compact?: boolean }) {
  const { data: d } = usePoll<any>('/api/impact', 5000, ['action', 'automation', 'command'])
  const cells: [string, string, string?][] = [
    ['Late minutes avoided', d ? `${d.late_minutes_avoided}` : '—', 'ok'],
    ['Late deliveries prevented', d ? `${d.late_deliveries_avoided}` : '—', 'ok'],
    ['Penalties avoided', d ? `₹${d.penalty_rs_avoided.toLocaleString('en-IN')}` : '—', 'ok'],
    ['Failed first attempts avoided', d ? `${d.failed_first_attempts_avoided}` : '—', 'ok'],
    ['Extra distance', d ? `${d.extra_km} km` : '—'],
    ['Extra CO₂', d ? `${d.extra_kgco2e} kg` : '—'],
  ]
  return (
    <section className={`imp ${compact ? 'compact' : ''}`} aria-label="Impact of decisions this run">
      <header><b>Impact this run</b><small>{d ? `${d.decisions} decisions, each compared with “continue and wait” · measured on the simulator` : 'loading…'}</small></header>
      <dl>{cells.slice(0, compact ? 4 : 6).map(([l, v, t]) => <div key={l} className={t}><dt>{l}</dt><dd className="mono">{v}</dd></div>)}</dl>
      {!compact && d && <p className="imp-note">{d.assumptions}</p>}
    </section>
  )
}
