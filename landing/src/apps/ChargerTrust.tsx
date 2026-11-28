// Charger Truth Layer panel: the station's own status feed next to what the fleet's charging sessions say.
import { Ghost, Gauge, ShieldCheck, Zap } from 'lucide-react'
import { ist, post, usePoll } from './api'

const VERDICT: Record<string, { label: string; tone: string; icon: any }> = {
  trusted: { label: 'Trusted', tone: 'live', icon: ShieldCheck },
  derated: { label: 'Derated', tone: 'warn', icon: Gauge },
  ghost: { label: 'Ghost charger', tone: 'crit', icon: Ghost },
  unrated: { label: 'No sessions yet', tone: '', icon: Zap },
}

export function ChargerTrust({ compact = false, lab = true }: { compact?: boolean; lab?: boolean }) {
  const { data } = usePoll<any>('/api/ops/chargers/truth', 3000, ['charger', 'input'])
  const stations: any[] = data?.stations ?? []
  const inject = (kind: string, target: string) => post('/api/lab/inject', { kind, target }).catch(() => {})
  return (
    <div className="ctr">
      <table className="tbl ctr-tbl">
        <thead><tr><th>Station</th><th>Feed says</th><th>Fleet sessions say</th><th className="num">Reliability</th><th className="num">Delivered</th>{!compact && <th>Last 12 sessions</th>}{lab && <th />}</tr></thead>
        <tbody>
          {stations.map((s) => {
            const v = VERDICT[s.verdict] ?? VERDICT.unrated
            return (
              <tr key={s.station_id}>
                <td><b>{s.name}</b><small>{s.connector} · {s.rated_kw ?? '—'} kW rated</small></td>
                <td><span className={`chip ${s.feed_status === 'online' ? 'live' : 'crit'}`}>{s.feed_status ?? 'unknown'}</span></td>
                <td><span className={`chip ${v.tone}`}><v.icon size={12} />{v.label}</span>{s.ghost && <small>last failure: {s.last_failure_reason ?? 'no power'}</small>}</td>
                <td className="num mono">{s.reliability_score ?? '—'}{s.reliability_score != null && <span className="muted">/100</span>}</td>
                <td className="num mono">{s.delivered_ratio != null ? `${Math.round(s.delivered_ratio * 100)}%` : '—'}</td>
                {!compact && <td><span className="ctr-sessions" aria-label={`${s.observations} sessions`}>{s.recent.map((o: any, i: number) => <i key={i} className={!o.ok ? 'fail' : o.kw_rated && o.kw_delivered / o.kw_rated < 0.6 ? 'slow' : 'ok'} title={`${ist(o.at)} · ${o.vehicle_id} · ${o.ok ? `${o.kw_delivered} kW` : o.reason}`} />)}</span></td>}
                {lab && <td className="ctr-lab"><button className="btn" onClick={() => inject('charger_dead', s.station_id)}>Kill</button><button className="btn" onClick={() => inject('charger_slow', s.station_id)}>Derate</button></td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      {!stations.length && <div className="skel" style={{ height: 90 }} />}
      <p className="ctr-rule">Ghost = {data?.rules?.ghost}. Derated = {data?.rules?.derated}. Scored inside the Condense transform (stage D); ghost stations are never offered as a charging option, derated ones are planned at the power they really deliver.</p>
    </div>
  )
}
