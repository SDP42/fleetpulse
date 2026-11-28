import { Battery, CalendarPlus, FileCheck2, FileWarning, Search, ShieldCheck } from 'lucide-react'
import { lazy, Suspense, useMemo, useState } from 'react'
import { Shell } from '../Shell'
import { API, get, usePoll } from '../api'
import type { Part } from '../Twin3D'
import './fleet.css'

const Twin3D = lazy(() => import('../Twin3D'))
import { SceneGuard } from '../kit/SceneGuard'

type Pack = { title: string; icon: any; path: (vid: string) => string }
const PACKS: Pack[] = [
  { title: 'Warranty pre-assessment', icon: FileCheck2, path: (v) => `/api/runs/current/vehicles/${v}/warranty` },
  { title: 'Battery usage certificate', icon: Battery, path: (v) => `/api/runs/current/vehicles/${v}/battery-certificate` },
  { title: 'Driver fair score', icon: ShieldCheck, path: (v) => `/api/runs/current/vehicles/${v}/fair-score` },
  { title: 'Insurance FNOL draft', icon: FileWarning, path: (v) => `/api/runs/current/vehicles/${v}/fnol` },
]
const RANK: Record<string, number> = { pull: 0, watch: 1, ok: 2 }
const TYPE: Record<string, string> = { ev: 'EV', diesel: 'Diesel', cng: 'CNG' }

function stateOf(v: number | null | undefined, warn: number, crit: number): Part['state'] {
  if (v == null) return 'none'
  return v >= crit ? 'alert' : v >= warn ? 'watch' : 'ok'
}

/** Components of the van, each lit from live telemetry and the trend/anomaly models. */
function partsFor(v: any, p: any, a: any): Part[] {
  const f = a?.features ?? {}
  const vib = p?.vibration?.current ?? f.vibration_rms_g
  const faults: string[] = v.fault_flags ?? []
  if (v.type === 'ev') return [
    { id: 'pack', name: 'Traction battery', state: stateOf(v.battery_temp_c, 45, 55), reading: v.battery_temp_c != null ? `${v.battery_temp_c.toFixed(1)} °C · ${v.soc_pct?.toFixed(0)}%` : undefined, pos: [0.35, 0.42, 0], size: [2.5, 0.16, 1.15] },
    { id: 'soc', name: 'State of charge', state: v.soc_pct == null ? 'none' : v.soc_pct < 15 ? 'alert' : v.soc_pct < 30 ? 'watch' : 'ok', reading: v.soc_pct != null ? `${v.soc_pct.toFixed(0)}%` : undefined, pos: [1.9, 1.0, 0.94], size: [0.2, 0.2, 0.04] },
    { id: 'motor', name: 'e-Axle motor', state: a?.flagged && (a.anomaly_score ?? 0) >= 0.6 ? 'watch' : 'ok', reading: a ? `anomaly ${a.anomaly_score.toFixed(2)}` : undefined, pos: [1.45, 0.4, 0], size: [0.5, 0.3, 0.6] },
    { id: 'cargo', name: 'Cargo bay', state: 'ok', reading: 'dry freight', pos: [0.68, 1.5, 0], size: [0.3, 0.3, 0.3] },
    { id: 'mounts', name: 'Suspension & mounts', state: stateOf(vib, 0.75, 0.95), reading: vib != null ? `${vib.toFixed(2)} g RMS` : undefined, pos: [-1.45, 0.62, 0], size: [0.3, 0.12, 1.3] },
  ]
  return [
    { id: 'engine', name: 'Engine', state: stateOf(v.engine_temp_c, 100, 115), reading: v.engine_temp_c != null ? `${v.engine_temp_c.toFixed(0)} °C coolant` : undefined, pos: [-1.6, 0.8, 0], size: [0.8, 0.45, 0.9] },
    { id: 'radiator', name: 'Cooling / radiator', state: faults.some((x) => /F101|P0217/.test(x)) ? 'alert' : stateOf(v.engine_temp_c, 100, 115), reading: faults.join(', ') || 'no fault codes', pos: [-2.18, 0.95, 0], size: [0.08, 0.5, 1.2] },
    { id: 'mounts', name: 'Engine mounts', state: stateOf(vib, 0.75, 0.95), reading: vib != null ? `${vib.toFixed(2)} g RMS` : undefined, pos: [-1.6, 0.52, 0], size: [0.9, 0.08, 1.1] },
    { id: 'fuel', name: v.type === 'cng' ? 'CNG cylinders' : 'Fuel tank', state: 'ok', pos: [0.5, 0.4, -0.55], size: [1.0, 0.25, 0.35] },
    { id: 'aux', name: 'Auxiliary battery', state: f.aux_voltage_v != null && f.aux_voltage_v < 12.4 ? 'watch' : 'ok', reading: f.aux_voltage_v != null ? `${f.aux_voltage_v} V` : undefined, pos: [-1.3, 0.85, 0.65], size: [0.25, 0.2, 0.2] },
  ]
}

export default function Fleet() {
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 3000, ['trip'])
  const { data: prog } = usePoll<any[]>('/api/ops/maintenance', 4000)
  const { data: anom } = usePoll<any[]>('/api/ai/anomalies', 4000)
  const [filter, setFilter] = useState<'all' | 'action' | 'ev' | 'ice'>('all')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [part, setPart] = useState<string | null>(null)
  const [pack, setPack] = useState<{ title: string; data: any } | null>(null)

  const rows = useMemo(() => {
    const P = new Map((prog ?? []).map((p) => [p.vehicle_id, p]))
    const A = new Map((anom ?? []).map((a) => [a.vehicle_id, a]))
    return (fleet?.vehicles ?? []).map((v: any) => {
      const p = P.get(v.vehicle_id), a = A.get(v.vehicle_id)
      const ttc = p?.temperature?.minutes_to_critical ?? null
      const health = p?.recommended_action === 'pull from service now' ? 'pull'
        : (a?.flagged && a.anomaly_score >= 0.6) || (ttc != null && ttc < 30) || v.fault_flags?.length ? 'watch' : 'ok'
      return { v, p, a, ttc, health }
    }).sort((x: any, y: any) => RANK[x.health] - RANK[y.health] || (x.ttc ?? 1e9) - (y.ttc ?? 1e9))
  }, [fleet, prog, anom])
  const shown = rows.filter((r: any) => (filter === 'all' || (filter === 'action' ? r.health !== 'ok' : filter === 'ev' ? r.v.type === 'ev' : r.v.type !== 'ev'))
    && (!q || `${r.v.vehicle_id} ${r.v.model} ${r.v.hub}`.toLowerCase().includes(q.toLowerCase())))
  const cur = rows.find((r: any) => r.v.vehicle_id === sel) ?? shown[0]
  const n = { all: rows.length, pull: rows.filter((r: any) => r.health === 'pull').length, watch: rows.filter((r: any) => r.health === 'watch').length }
  const parts = cur ? partsFor(cur.v, cur.p, cur.a) : []
  const curPart = parts.find((x) => x.id === part)

  async function open(p: Pack) {
    if (!cur) return
    setPack({ title: p.title, data: null })
    setPack({ title: p.title, data: await get(p.path(cur.v.vehicle_id)).catch(() => ({ error: 'unavailable' })) })
  }

  return (
    <Shell theme="ops" title="Fleet">
      <div className="fl">
        <section className="fl-main">
          <header className="fl-head">
            <div>
              <h1>Fleet health</h1>
              <p className="fl-sum">
                <b>{n.all}</b> vans · <b className="tone-routine">{n.all - n.pull}</b> fit to run · <b className={n.pull ? 'tone-urgent' : ''}>{n.pull}</b> to pull now · <b className={n.watch ? 'tone-high' : ''}>{n.watch}</b> to watch
              </p>
            </div>
            <a className="btn" href={`${API}/api/export/service-bookings.ics`} download><CalendarPlus size={15} />Service bookings .ics</a>
          </header>
          <div className="fl-tools">
            <div className="seg" role="tablist">
              {([['all', 'All'], ['action', 'Needs action'], ['ev', 'Electric'], ['ice', 'Diesel & CNG']] as const).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
              ))}
            </div>
            <label className="fl-search"><Search size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Vehicle, model or hub" aria-label="Search vehicles" /></label>
          </div>
          <div className="fl-tablewrap">
            <table className="tbl fl-tbl">
              <thead><tr><th>Vehicle</th><th>Hub</th><th>Now</th><th>Health</th><th className="num">Temp</th><th>Charge</th><th className="num">To critical</th><th className="num">Anomaly</th><th>Faults</th></tr></thead>
              <tbody>
                {shown.map(({ v, p, a, ttc, health }: any) => {
                  const t = p?.temperature
                  const temp = v.type === 'ev' ? v.battery_temp_c : v.engine_temp_c
                  const tPct = t && temp != null ? Math.min(100, (temp / t.crit) * 100) : 0
                  return (
                    <tr key={v.vehicle_id} className={cur?.v.vehicle_id === v.vehicle_id ? 'on' : ''} onClick={() => { setSel(v.vehicle_id); setPart(null); setPack(null) }} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(v.vehicle_id)}>
                      <td><b className="mono">{v.vehicle_id}</b><small>{TYPE[v.type]} · {v.model.replace(' (synthetic)', '')}</small></td>
                      <td className="fl-hub">{(v.hub ?? '').replace('H-', '')}</td>
                      <td>{v.trip_id ? <span className="chip">on {v.trip_id}</span> : <span className="muted">idle</span>}</td>
                      <td><span className={`chip ${health === 'pull' ? 'crit' : health === 'watch' ? 'warn' : 'live'}`}>{health === 'pull' ? 'Pull now' : health === 'watch' ? 'Watch' : 'OK'}</span></td>
                      <td className="num"><span className="mono">{temp != null ? `${temp.toFixed(0)}°` : '—'}</span><span className="meter"><i style={{ width: `${tPct}%` }} className={temp >= (t?.crit ?? 1e9) ? 'crit' : temp >= (t?.warn ?? 1e9) ? 'warn' : ''} /><em style={{ left: `${t ? (t.warn / t.crit) * 100 : 80}%` }} /></span></td>
                      <td>{v.soc_pct != null ? <span className="fl-soc"><span className="meter"><i style={{ width: `${v.soc_pct}%` }} className={v.soc_pct < 15 ? 'crit' : v.soc_pct < 30 ? 'warn' : ''} /></span><span className="mono">{v.soc_pct.toFixed(0)}%</span></span> : <span className="muted">—</span>}</td>
                      <td className={`num mono ${ttc != null && ttc < 5 ? 'tone-urgent' : ttc != null && ttc < 30 ? 'tone-high' : 'muted'}`}>{ttc == null ? 'stable' : ttc < 1 ? '<1 min' : `${ttc.toFixed(0)} min`}</td>
                      <td className={`num mono ${a?.flagged && a.anomaly_score >= 0.6 ? 'tone-high' : 'muted'}`}>{a ? a.anomaly_score.toFixed(2) : '—'}</td>
                      <td className="mono fl-faults">{v.fault_flags?.join(' ') || <span className="muted">none</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!rows.length && <div className="skel" style={{ height: 300 }} />}
            {rows.length > 0 && !shown.length && <div className="empty">No vehicles match.</div>}
          </div>
        </section>

        <aside className="fl-side" aria-label="Selected vehicle">
          {cur && <>
            <div className="fl-side-h">
              <div><h2 className="mono">{cur.v.vehicle_id}</h2><small>{cur.v.model} · {cur.v.length_m} m · {cur.v.hub}</small></div>
              <span className={`chip ${cur.health === 'pull' ? 'crit' : cur.health === 'watch' ? 'warn' : 'live'}`}>{cur.p?.recommended_action ?? 'ok'}</span>
            </div>
            <Suspense fallback={<div className="skel" style={{ height: 280 }} />}>
              <SceneGuard><Twin3D parts={parts} selected={part} onPick={(id) => setPart(id || null)} /></SceneGuard>
            </Suspense>
            <ol className="fl-parts">
              {parts.map((x) => (
                <li key={x.id}><button className={part === x.id ? 'on' : ''} onClick={() => setPart(x.id)}>
                  <span className={`dot s-${x.state}`} /><span>{x.name}</span><span className="mono muted">{x.reading ?? '—'}</span>
                </button></li>
              ))}
            </ol>
            {curPart && cur.p?.temperature?.slope_per_min != null && (curPart.id === 'pack' || curPart.id === 'engine') && (
              <p className="fl-note">Trend: {cur.p.temperature.slope_per_min > 0 ? '+' : ''}{cur.p.temperature.slope_per_min.toFixed(1)} °C/min over {cur.p.temperature.samples} samples (fit r² {cur.p.temperature.r2}). Warn {cur.p.temperature.warn} °C, critical {cur.p.temperature.crit} °C.</p>
            )}
            <div className="sec">Packets for workshop, OEM and insurer</div>
            <div className="fl-packs">{PACKS.filter((p) => cur.v.type === 'ev' || p.title !== 'Battery usage certificate').map((p) => <button key={p.title} className={`btn ${pack?.title === p.title ? 'primary' : ''}`} onClick={() => open(p)}><p.icon size={15} />{p.title}</button>)}</div>
            {pack && (
              <div className="fl-pack">
                {!pack.data ? <div className="skel" style={{ height: 100 }} /> : <>
                  {['verdict', 'grade', 'fair_score', 'status', 'usage_score', 'recommended_action', 'message', 'residual_value_signal', 'note'].filter((k) => pack.data[k] != null).map((k) => (
                    <div key={k} className="kvr"><small>{k.replace(/_/g, ' ')}</small><b>{String(pack.data[k])}</b></div>
                  ))}
                  {pack.data.integrity && <small className="mono muted">sha256 {pack.data.integrity.sha256.slice(0, 16)}… tamper-evident</small>}
                </>}
              </div>
            )}
          </>}
        </aside>
      </div>
    </Shell>
  )
}
