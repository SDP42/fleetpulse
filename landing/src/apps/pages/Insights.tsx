import { Shell } from '../Shell'
import { usePoll } from '../api'
import './insights.css'

const REASON: Record<string, string> = { LATE: 'Projected late', ROAD_DELAY: 'Road congestion', BAY_WAIT: 'Bay wait', LOW_RESERVE: 'Battery below reserve', TEMP_SUSTAINED: 'Overheating', VIBRATION: 'Vibration', SAFETY_PATTERN: 'Harsh driving pattern', HAZARD_FLOOD: 'Flooded road', DATA_STALE: 'Stale data', FAULT_CODE: 'Fault code' }
const BAND = ['routine', 'monitor', 'high', 'urgent']

function Bars({ rows, max, fmt = (v: number) => String(v), tone }: { rows: [string, number][]; max?: number; fmt?: (v: number) => string; tone?: (k: string) => string }) {
  const m = max ?? Math.max(1, ...rows.map((r) => r[1]))
  return (
    <ol className="in-bars">
      {rows.map(([k, v]) => (
        <li key={k}><span className="in-bars-k">{k}</span><span className="in-bars-t"><i style={{ width: `${(v / m) * 100}%` }} className={tone?.(k) ?? ''} /></span><span className="mono">{fmt(v)}</span></li>
      ))}
    </ol>
  )
}

export default function Insights() {
  const { data: s } = usePoll<any>('/api/insights/summary', 5000, ['trip', 'alert'])
  const { data: ml } = usePoll<any>('/api/ml/metrics', 600000)
  const { data: health } = usePoll<any>('/api/health', 5000)
  const hubs = Object.entries<any>(s?.by_hub ?? {}).map(([h, v]) => [h.replace('H-', ''), v] as [string, any]).sort((a, b) => b[1].late / b[1].trips - a[1].late / a[1].trips)
  const hist: [number, number][] = s?.lateness_hist ?? []
  const hMax = Math.max(1, ...hist.map((h) => h[1]))
  const topics = Object.entries<number>(s?.events_by_topic ?? {}).sort((a, b) => b[1] - a[1])
  const auto = s?.automation ?? { tiers: {}, status: {}, total: 0 }

  return (
    <Shell theme="ops" title="Insights">
      <div className="page in">
        <header className="page-h">
          <div><h1>Operations insights</h1><p>How well the fleet is keeping its promises this run, why deliveries slip, what automation handled, and how much data the pipeline carried. Run <span className="mono">{s?.run_id}</span> · {s?.clock_ist} IST.</p></div>
        </header>

        <section className="in-lead">
          <div><span className="in-big mono">{s ? `${s.on_time_pct}%` : '—'}</span><span className="muted">of {s?.trips ?? '—'} live deliveries on time</span></div>
          <div><span className="in-big mono tone-high">{s?.late ?? '—'}</span><span className="muted">projected late · avg {s?.avg_late_min ?? '—'} min</span></div>
          <div><span className="in-big mono">{auto.total}</span><span className="muted">automated decisions</span></div>
          <div><span className="in-big mono">{health?.kafka?.produced?.toLocaleString() ?? '—'}</span><span className="muted">records through Condense Kafka</span></div>
        </section>

        <div className="in-grid">
          <article className="card">
            <h3>Why deliveries are at risk</h3>
            <Bars rows={Object.entries<number>(s?.reasons ?? {}).map(([k, v]) => [REASON[k] ?? k, v] as [string, number]).slice(0, 9)} />
            {!Object.keys(s?.reasons ?? {}).length && <div className="empty">No risk drivers yet.</div>}
          </article>
          <article className="card">
            <h3>Lateness distribution <span className="muted">minutes vs promise</span></h3>
            <div className="in-hist">
              {hist.map(([b, n]) => <div key={b} className={b > 0 ? 'late' : ''}><i style={{ height: `${(n / hMax) * 100}%` }} /><small className="mono">{b > 0 ? `+${b}` : b}</small><span className="mono">{n}</span></div>)}
            </div>
          </article>
          <article className="card">
            <h3>Risk bands now</h3>
            <Bars rows={BAND.map((b) => [b, s?.risk_bands?.[b] ?? 0] as [string, number])} tone={(k) => k === 'urgent' ? 'crit' : k === 'high' ? 'warn' : k === 'monitor' ? 'sel' : ''} />
          </article>
          <article className="card">
            <h3>Late share by hub</h3>
            <Bars rows={hubs.map(([h, v]) => [h, Math.round((100 * v.late) / Math.max(1, v.trips))] as [string, number])} max={100} fmt={(v) => `${v}%`} tone={(k) => { const v = s?.by_hub?.[`H-${k}`]; return v && v.late / v.trips > 0.4 ? 'warn' : '' }} />
          </article>
          <article className="card">
            <h3>Automation by tier <span className="muted">who acted without a human</span></h3>
            <Bars rows={Object.entries<number>(auto.tiers).map(([k, v]) => [k.replace(/_/g, ' '), v] as [string, number])} />
            <p className="in-sub">{Object.entries<number>(auto.status).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`).join(' · ') || 'No automations fired yet.'}</p>
          </article>
          <article className="card">
            <h3>Records per Kafka topic</h3>
            <Bars rows={topics.map(([k, v]) => [k, v] as [string, number])} fmt={(v) => v.toLocaleString()} />
          </article>
          <article className="card in-wide">
            <h3>Model quality · held-out synthetic scenarios</h3>
            <table className="tbl">
              <thead><tr><th>Method</th><th className="num">ETA error (MAE)</th><th className="num">Late precision</th><th className="num">Late recall</th><th className="num">F1</th></tr></thead>
              <tbody>
                {[['GPS + deadline only', 'gps_deadline_only', 'gps_deadline_only'], ['Rule engine (stream)', 'rule_engine', 'rule_projected_late'], ['ML-corrected (MLP)', 'ml_corrected', 'mlp_p_ge_0.5']].map(([n, e, l]) => (
                  <tr key={n}><td>{n}</td><td className="num mono">{ml?.eta_mae_min?.[e] ?? '—'} min</td><td className="num mono">{ml?.late_detection?.[l]?.precision ?? '—'}</td><td className="num mono">{ml?.late_detection?.[l]?.recall ?? '—'}</td><td className="num mono">{ml?.late_detection?.[l]?.f1 ?? '—'}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="in-sub">{ml?.train_scenarios} training and {ml?.test_scenarios} test scenarios · AUC {ml?.late_detection?.mlp_auc}. {s?.fleet?.vehicles} vans, {s?.fleet?.ev_share}% electric.</p>
          </article>
        </div>
      </div>
    </Shell>
  )
}
