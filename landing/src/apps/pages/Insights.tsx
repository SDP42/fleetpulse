// /insights: operations BI for the current run. Every chart is computed from live trip states, the automation log and
// the pipeline counters; nothing is sampled or invented.
import { Activity, Bot, Database, GitFork, Grid3x3, Target, Timer } from 'lucide-react'
import { Shell } from '../Shell'
import { ImpactStrip } from '../ImpactStrip'
import { usePoll } from '../api'
import { Columns, Line, SERIES, STATUS, useSeries } from '../charts'
import { Readout } from '../kit'
import { Bullets, Donut, FactorHeat, RiskScatter, SankeyFlow, SegBar } from '../insightCharts'
import { Ring, Spark } from '../ui'
import './insights.css'

const TOPIC_COL: Record<string, string> = { 'raw.vehicle.v1': '#7aa7d6', 'raw.ops.v1': '#c9b37e', 'raw.infra.v1': '#6cc4a4', 'raw.context.v1': '#8fb8c9',
  'state.v1': '#c9d0d5', 'alerts.v1': '#f0524f', 'workflow.v1': '#e05ad6', 'ml.v1': '#d68fb4', 'rejected.v1': '#f2a93b' }

export default function Insights() {
  const { data: s } = usePoll<any>('/api/insights/summary', 5000, ['trip', 'alert'])
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 5000, ['trip'])
  const { data: ml } = usePoll<any>('/api/ml/metrics', 600000)
  const { data: health } = usePoll<any>('/api/health', 5000)
  const { data: hist0 } = usePoll<any>('/api/insights/history', 20000)
  const trips: any[] = fleet?.trips ?? []
  const hubs = Object.entries<any>(s?.by_hub ?? {}).map(([h, v]) => ({ label: h.replace('H-', ''), value: Math.round(100 * (1 - v.late / Math.max(1, v.trips))), note: `${v.trips - v.late} of ${v.trips} on time` }))
    .sort((a, b) => a.value - b.value)
  const hist: [number, number][] = s?.lateness_hist ?? []
  const topics = Object.entries<number>(s?.events_by_topic ?? {}).sort((a, b) => b[1] - a[1])
  const auto = s?.automation ?? { tiers: {}, status: {}, total: 0 }
  const live0 = useSeries(s?.on_time_pct, s?.clock_ist)
  const onTime = mergeSeries(hist0?.on_time ?? [], live0)
  const prod = useSeries(health?.kafka?.produced ?? (s?.events_by_topic ? Object.values<number>(s.events_by_topic).reduce((a, b) => a + b, 0) : null), health?.sim?.clock_ist)
  const rate = prod.slice(1).map((p, i) => ({ x: p.x, y: Math.max(0, p.y - prod[i].y) }))
  const throughput = (hist0?.records_per_min?.length ?? 0) >= 2 ? hist0.records_per_min : rate
  const totalRecords = Object.values<number>(s?.events_by_topic ?? {}).reduce((a, b) => a + b, 0)
  const tierCol: Record<string, string> = { autonomous: '#4fd18b', auto_with_undo: '#4cc9f0', human_required: '#e05ad6' }

  return (
    <Shell theme="ops" title="Insights">
      <div className="page in">
        <header className="page-h">
          <div><h1>Operations insights</h1><p>How well the fleet keeps its promises this run, where lateness comes from, what automation handled and what the pipeline carried. Run <span className="mono">{s?.run_id ?? '--'}</span>, {s?.clock_ist ?? '--'} IST.</p></div>
        </header>
        <ImpactStrip />

        <section className="in-lead">
          <div className="in-lead-g">
            <Ring value={s?.on_time_pct ?? 0} size={92} stroke={9} color={(s?.on_time_pct ?? 0) >= 90 ? 'var(--live)' : (s?.on_time_pct ?? 0) >= 70 ? 'var(--warn)' : 'var(--crit)'} label={s ? `${Math.round(s.on_time_pct)}%` : '--'} />
            <span><small>On time</small><em>of {s?.trips ?? '--'} live deliveries</em></span>
          </div>
          <div><small>Projected late</small><b className={s?.late ? 'warn' : ''}><Readout value={s?.late} /></b><em>avg {s?.avg_late_min ?? '--'} min late</em></div>
          <div><small>First attempts saved</small><b><Readout value={s?.first_attempt?.avoided} /></b><em>{s?.first_attempt?.flagged ?? 0} at risk now (simulated)</em></div>
          <div><small>Automated decisions</small><b><Readout value={auto.total} /></b><em>{auto.status?.pending_approval ?? 0} waiting for a human</em></div>
          <div><small>Records through the stream</small><b><Readout value={totalRecords || null} /></b><Spark data={throughput.map((p: any) => p.y)} w={150} h={18} color="var(--sel)" fill={false} /></div>
        </section>

        <div className="in-grid">
          <article className="card in-span2">
            <h3><GitFork size={14} />Where lateness comes from <span className="muted">hub → strongest cause → outcome, by delivery</span></h3>
            <SankeyFlow trips={trips} />
          </article>
          <article className="card">
            <h3><Bot size={14} />Automation by tier <span className="muted">who acted</span></h3>
            <Donut center={auto.total} sub="decisions" parts={Object.entries<number>(auto.tiers).map(([k, v]) => ({ label: k.replace(/_/g, ' '), value: v, color: tierCol[k] ?? '#9fb0bf' }))} />
            <p className="in-sub">{Object.entries<number>(auto.status).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`).join(', ') || 'No automations fired yet.'}</p>
          </article>

          <article className="card in-span2">
            <h3><Target size={14} />Risk landscape <span className="muted">every live delivery; size is km left; click to open in Dispatch</span></h3>
            <RiskScatter trips={trips} />
          </article>
          <article className="card">
            <h3><Activity size={14} />On time by hub <span className="muted">target 90 %</span></h3>
            <Bullets rows={hubs} />
          </article>

          <article className="card in-span2">
            <h3><Grid3x3 size={14} />Why the riskiest deliveries rank first <span className="muted">points each factor adds to R</span></h3>
            <FactorHeat trips={trips} />
          </article>
          <article className="card">
            <h3><Timer size={14} />Lateness distribution <span className="muted">minutes vs promise</span></h3>
            <Columns label="Deliveries by minutes late" height={200} data={hist.map(([b, n]) => ({ x: b > 0 ? `+${b}` : String(b), y: n, tip: `${n} deliveries ${b > 0 ? `about ${b} min late` : b < 0 ? `about ${-b} min early` : 'on the dot'}` }))} tone={(d) => (d.x.startsWith('+') ? STATUS.warning : STATUS.good)} />
          </article>

          <article className="card">
            <h3>On-time rate <span className="muted">by simulated minute</span></h3>
            <Line label="On-time percentage over time" height={150} points={onTime} unit="%" yMin={0} />
          </article>
          <article className="card">
            <h3>Pipeline throughput <span className="muted">input records per simulated minute</span></h3>
            <Line label="Input records per simulated minute" height={150} points={throughput} color={SERIES[2]} />
          </article>
          <article className="card">
            <h3><Database size={14} />Topic mix <span className="muted">share of all records</span></h3>
            <SegBar parts={topics.map(([k, v]) => ({ label: k, value: v, color: TOPIC_COL[k] ?? '#9fb0bf' }))} />
          </article>

          <article className="card in-wide">
            <h3>Model quality <span className="muted">held-out synthetic scenarios</span></h3>
            <div className="in-models">
              {[['GPS + deadline only', 'gps_deadline_only', 'gps_deadline_only'], ['Rule engine (in the stream)', 'rule_engine', 'rule_projected_late'], ['ML-corrected (MLP)', 'ml_corrected', 'mlp_p_ge_0.5']].map(([n, e, l]) => {
                const mae = ml?.eta_mae_min?.[e], f1 = ml?.late_detection?.[l]?.f1
                const worst = Math.max(...['gps_deadline_only', 'rule_engine', 'ml_corrected'].map((k) => ml?.eta_mae_min?.[k] ?? 0), 1)
                return (
                  <div key={n} className="in-model">
                    <b>{n}</b>
                    <div className="in-m-row"><span>ETA error</span><span className="in-m-bar"><i style={{ width: `${mae != null ? (mae / worst) * 100 : 0}%` }} /></span><em className="mono">{mae ?? '--'} min</em></div>
                    <div className="in-m-row"><span>Late F1</span><span className="in-m-bar f1"><i style={{ width: `${(f1 ?? 0) * 100}%` }} /></span><em className="mono">{f1 ?? '--'}</em></div>
                    <small className="muted mono">precision {ml?.late_detection?.[l]?.precision ?? '--'}, recall {ml?.late_detection?.[l]?.recall ?? '--'}</small>
                  </div>
                )
              })}
            </div>
            <p className="in-sub">{ml?.train_scenarios ?? '--'} training and {ml?.test_scenarios ?? '--'} test scenarios, AUC {ml?.late_detection?.mlp_auc ?? '--'}. {s?.fleet?.vehicles ?? '--'} vans, {s?.fleet?.ev_share ?? '--'}% electric.</p>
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
