import { Shell } from '../Shell'
import { usePoll } from '../api'
import { Columns, HBars, Line, SERIES, STATUS, useSeries } from '../charts'
import './insights.css'

const REASON: Record<string, string> = { LATE: 'Projected late', ROAD_DELAY: 'Road congestion', BAY_WAIT: 'Bay wait', LOW_RESERVE: 'Battery below reserve', TEMP_SUSTAINED: 'Overheating', VIBRATION: 'Vibration', SAFETY_PATTERN: 'Harsh driving pattern', HAZARD_FLOOD: 'Flooded road', DATA_STALE: 'Stale data', FAULT_CODE: 'Fault code' }
const BAND = ['routine', 'monitor', 'high', 'urgent']

export default function Insights() {
  const { data: s } = usePoll<any>('/api/insights/summary', 5000, ['trip', 'alert'])
  const { data: ml } = usePoll<any>('/api/ml/metrics', 600000)
  const { data: health } = usePoll<any>('/api/health', 5000)
  const hubs = Object.entries<any>(s?.by_hub ?? {}).map(([h, v]) => [h.replace('H-', ''), v] as [string, any]).sort((a, b) => b[1].late / b[1].trips - a[1].late / a[1].trips)
  const hist: [number, number][] = s?.lateness_hist ?? []
  const topics = Object.entries<number>(s?.events_by_topic ?? {}).sort((a, b) => b[1] - a[1])
  const auto = s?.automation ?? { tiers: {}, status: {}, total: 0 }
  const { data: hist0 } = usePoll<any>('/api/insights/history', 20000)
  const live0 = useSeries(s?.on_time_pct, s?.clock_ist)
  // seeded from the event log so a freshly opened page is never empty; live points extend it
  const onTime = mergeSeries(hist0?.on_time ?? [], live0)
  const prod = useSeries(health?.kafka?.produced, health?.sim?.clock_ist)
  const rate = prod.slice(1).map((p, i) => ({ x: p.x, y: Math.max(0, p.y - prod[i].y) }))

  return (
    <Shell theme="ops" title="Insights">
      <div className="page in">
        <header className="page-h">
          <div><h1>Operations insights</h1><p>How well the fleet is keeping its promises this run, why deliveries slip, what automation handled, and how much data the pipeline carried. Run <span className="mono">{s?.run_id}</span> · {s?.clock_ist} IST.</p></div>
        </header>

        <section className="in-lead">
          <div><span className="in-big mono">{s ? `${s.on_time_pct}%` : '—'}</span><span className="muted">of {s?.trips ?? '—'} live deliveries on time</span></div>
          <div><span className="in-big mono tone-high">{s?.late ?? '—'}</span><span className="muted">projected late · avg {s?.avg_late_min ?? '—'} min</span></div>
          <div><span className="in-big mono">{s?.first_attempt?.avoided ?? '—'}</span><span className="muted">failed first attempts avoided (simulated) · {s?.first_attempt?.flagged ?? 0} at risk now</span></div>
          <div><span className="in-big mono">{auto.total}</span><span className="muted">automated decisions</span></div>
          <div><span className="in-big mono">{health?.kafka?.produced?.toLocaleString() ?? '—'}</span><span className="muted">records through Condense Kafka</span></div>
        </section>

        <div className="in-grid">
          <article className="card">
            <h3>Why deliveries are at risk</h3>
            <HBars rows={Object.entries<number>(s?.reasons ?? {}).slice(0, 9).map(([k, v]) => ({ label: REASON[k] ?? k.replace(/_/g, ' ').toLowerCase(), value: v, note: `${v} of ${s?.trips} deliveries` }))} />
          </article>
          <article className="card">
            <h3>Lateness distribution <span className="muted">minutes vs promise</span></h3>
            <Columns label="Deliveries by minutes late" data={hist.map(([b, n]) => ({ x: b > 0 ? `+${b}` : String(b), y: n, tip: `${n} deliveries ${b > 0 ? `≈${b} min late` : b < 0 ? `≈${-b} min early` : 'on the dot'}` }))} tone={(d) => (d.x.startsWith('+') ? STATUS.warning : STATUS.good)} />
          </article>
          <article className="card">
            <h3>Risk bands now</h3>
            <HBars rows={BAND.map((b) => ({ label: b, value: s?.risk_bands?.[b] ?? 0, color: b === 'urgent' ? STATUS.critical : b === 'high' ? STATUS.warning : b === 'monitor' ? STATUS.info : STATUS.good }))} />
          </article>
          <article className="card">
            <h3>Late share by hub</h3>
            <HBars max={100} unit="%" rows={hubs.map(([h, v]) => ({ label: h, value: Math.round((100 * v.late) / Math.max(1, v.trips)), note: `${v.late} of ${v.trips} late`, color: v.late / v.trips > 0.4 ? STATUS.warning : SERIES[0] }))} />
          </article>
          <article className="card">
            <h3>Automation by tier <span className="muted">who acted without a human</span></h3>
            <HBars rows={Object.entries<number>(auto.tiers).map(([k, v]) => ({ label: k.replace(/_/g, ' '), value: v }))} />
            <p className="in-sub">{Object.entries<number>(auto.status).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`).join(' · ') || 'No automations fired yet.'}</p>
          </article>
          <article className="card">
            <h3>Records per Kafka topic</h3>
            <HBars rows={topics.map(([k, v]) => ({ label: k, value: v }))} />
          </article>
          <article className="card in-half">
            <h3>On-time rate · live <span className="muted">this run, by simulated minute</span></h3>
            <Line label="On-time percentage over time" points={onTime} unit="%" yMin={0} />
          </article>
          <article className="card in-half">
            <h3>Pipeline throughput <span className="muted">input records per simulated minute, from the event log</span></h3>
            <Line label="Input records per simulated minute" points={(hist0?.records_per_min?.length ?? 0) >= 2 ? hist0.records_per_min : rate} color={SERIES[2]} />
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

function mergeSeries(a: { x: string; y: number }[], b: { x: string; y: number }[]) {
  const m = new Map(a.map((p) => [p.x, p.y]))
  for (const p of b) m.set(p.x, p.y)
  return [...m.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([x, y]) => ({ x, y })).slice(-60)
}
