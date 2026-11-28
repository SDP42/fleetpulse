import { AlertTriangle, CheckCircle2, Clock, ExternalLink, GitCompareArrows, Route, Sparkles, XCircle, Zap } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MapView, type Line, type Point } from '../MapView'
import { TwinLegend } from '../twin/TwinLegend'
import { useTwinData } from '../twin/data'
import { Shell } from '../Shell'
import { bandOf, get, ist, post, usePoll } from '../api'
import './ops.css'

const NAMES: Record<string, string> = { D: 'Deadline', H: 'Health', E: 'Energy', C: 'Congestion', L: 'Loading bay', S: 'Safety' }

export default function Ops() {
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 2500, ['trip', 'alert'])
  const { data: live } = usePoll<any>('/api/geo/live', 1500)
  const { data: world } = usePoll<any>('/api/geo/world', 600000)
  const [sel, setSel] = useState<string | null>(null)
  const [flyKey, setFlyKey] = useState<string | null>(null) // only user selections fly; polling never moves the camera
  const [cmp, setCmp] = useState<any | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const trips: any[] = fleet?.trips ?? []
  const trip = trips.find((t) => t.trip_id === sel) ?? trips[0]
  const [params] = useSearchParams()
  useEffect(() => {
    const want = params.get('trip')
    if (want && trips.some((t) => t.trip_id === want)) { setSel(want); setFlyKey(`${want}:${Date.now()}`) } // ⌘K / deep link
  }, [params.get('trip'), trips.length > 0])
  useEffect(() => { if (!sel && trips[0] && !params.get('trip')) setSel(trips[0].trip_id) }, [trips.length])
  const { data: changes } = usePoll<any[]>(trip ? `/api/runs/current/trips/${trip.trip_id}/changes?limit=4` : null, 4000, ['change'])

  const { vans, twin, layers, setLayers } = useTwinData(fleet, live)
  const lines: Line[] = useMemo(() => {
    const out: Line[] = []
    for (const [vid, r] of Object.entries<any>(world?.routes ?? {})) {
      out.push({ id: `plan-${vid}`, coords: r.coords.map((c: number[]) => [c[1], c[0]]), color: trip?.vehicle_id === vid ? '#6cb6ff' : '#3b4b5c', width: trip?.vehicle_id === vid ? 5 : 3, opacity: 0.85 })
    }
    cmp?.routes?.forEach((r: any) => out.push({ id: `cmp-${r.id}`, coords: r.geometry, color: r.recommended ? '#3ee6c1' : r.flooded || !r.feasible ? '#ff5468' : '#ffb020', width: r.recommended ? 6 : 4, dashed: !r.recommended, opacity: 0.95 }))
    return out
  }, [world, cmp, trip?.vehicle_id])
  const points: Point[] = useMemo(() => [
    ...(world?.zones ?? []).map((z: any) => ({ id: z.id, lat: z.lat, lon: z.lon, kind: 'bay' as const, label: `${z.id} · ${z.name}` })),
    ...(live?.hazards ?? []).map((h: any) => ({ id: h.id, lat: h.lat, lon: h.lon, kind: 'flood' as const, label: `${h.name}: flooding likely (${Math.round(h.confidence * 100)}%)` })),
  ], [world, live?.hazards?.length])
  const fit = cmp?.routes?.[0]?.geometry ?? null
  const focusVan = flyKey ? vans.find((v) => v.vehicle_id === trip?.vehicle_id) : null
  const focus = useMemo(() => (focusVan && flyKey ? { key: flyKey, lon: focusVan.lon, lat: focusVan.lat } : null), [flyKey, !!focusVan])

  async function compare() {
    if (!trip) return
    setCmp(null); setNote('Fetching real alternatives from OSRM…')
    try { setCmp(await get(`/api/geo/compare/${trip.vehicle_id}`)); setNote(null) } catch { setNote('Routing service unavailable — try again shortly.') }
  }
  async function approve(c: any) {
    setBusy(true)
    try {
      await post('/api/runs/current/actions', { trip_id: trip.trip_id, candidate_id: c.candidate_id, expected_version: trip.state_version, action_type: 'accept' })
      setNote(`Approved: ${c.label}. The decision is flowing back through the stream…`)
    } catch (e: any) {
      setNote(e.status === 409 ? 'Evidence changed since you looked — the options refreshed. Choose again.' : `Not applied: ${JSON.stringify(e.body?.detail ?? e.message)}`)
    } finally { setBusy(false) }
  }

  const late = trip?.lateness_min ?? 0
  return (
    <Shell theme="ops" title="Dispatch">
      <div className="ops">
        <aside className="ops-rail" aria-label="Deliveries ranked by risk">
          <div className="ops-kpis">
            <div className="kv"><small>Active deliveries</small><b>{trips.length || '—'}</b></div>
            <div className="kv"><small>At risk</small><b className="tone-high">{trips.filter((t) => t.risk.R >= 60).length}</b></div>
            <div className="kv"><small>Open cases</small><b>{fleet?.open_cases?.length ?? 0}</b></div>
          </div>
          <h2 className="rail-h">Deliveries by risk</h2>
          {!trips.length && [0, 1, 2].map((i) => <div key={i} className="skel" style={{ height: 64, margin: '8px 0' }} />)}
          {trips.map((t) => {
            const b = bandOf(t.risk.R, t.risk.critical)
            return (
              <button key={t.trip_id} className={`trip ${t.trip_id === trip?.trip_id ? 'on' : ''}`} onClick={() => { setSel(t.trip_id); setCmp(null); setFlyKey(`${t.trip_id}:${Date.now()}`) }}>
                <span className={`r tone-${b}`}>{Math.round(t.risk.R)}</span>
                <span className="t"><b>{t.delivery_id}</b> <span className="mono">{t.vehicle_id}</span><small>ETA {ist(t.eta)} · due {ist(t.deadline)}</small></span>
                <span className={`late ${t.lateness_min > 0 ? 'tone-high' : 'tone-routine'}`}>{t.lateness_min > 0 ? `+${Math.round(t.lateness_min)}m` : 'on time'}</span>
              </button>
            )
          })}
        </aside>

        <section className="ops-map" aria-label="Live fleet map">
          <MapView theme="dark" vans={vans} lines={lines} points={points} selected={trip?.vehicle_id} onSelect={(vid) => { const t = trips.find((x) => x.vehicle_id === vid); if (t) setSel(t.trip_id) }} fit={fit} pitch={45} twin={twin} focus={focus} sunAt={fleet?.as_of} />
          <TwinLegend layers={layers} onChange={setLayers} sunAt={fleet?.as_of} />
          {live?.rain_mm_h ? <div className="map-chip chip warn">Rain {Math.round(live.rain_mm_h)} mm/h</div> : null}
          <div className="legend"><span><i style={{ background: '#6cb6ff' }} />Selected route</span><span><i style={{ background: '#3ee6c1' }} />Recommended</span><span><i style={{ background: '#ffb020' }} />Alternative</span><span><i style={{ background: '#ff5468' }} />Blocked</span></div>
        </section>

        <aside className="ops-drawer" aria-label="Selected delivery">
          {!trip ? <div className="empty">Waiting for the first trip state from the stream…</div> : (
            <>
              <header className="dh">
                <div><small className="muted">{trip.trip_id} · {trip.customer}</small><h1>{trip.delivery_id}</h1></div>
                <div className={`big ${late > 0 ? 'tone-high' : 'tone-routine'}`}>{late > 0 ? `+${Math.round(late)}` : Math.round(trip.slack_min)}<small>{late > 0 ? 'min late' : 'min spare'}</small></div>
              </header>
              <div className="facts">
                <span><Clock size={14} /> ETA <b>{ist(trip.eta)}</b> <small>({ist(trip.eta_interval?.[0])}–{ist(trip.eta_interval?.[1])})</small></span>
                <span>Due <b>{ist(trip.deadline)}</b></span>
                <span><Zap size={14} /> Arrival charge <b className={trip.arrival_soc_pct != null && trip.arrival_soc_pct < trip.reserve_pct ? 'tone-high' : ''}>{trip.arrival_soc_pct ?? '—'}%</b></span>
                {trip.ml?.p_late != null && <span><Sparkles size={14} /> ML P(late) <b>{Math.round(trip.ml.p_late * 100)}%</b></span>}
              </div>
              {trip.first_attempt?.status === 'flagged' || trip.first_attempt?.avoided ? (
                <div className={`fa-note ${trip.first_attempt.avoided ? 'ok' : ''}`}>
                  <b>{trip.first_attempt.avoided ? 'Failed first attempt avoided' : `First attempt likely to fail · ${Math.round(trip.first_attempt.risk * 100)}`}</b>
                  <small>{trip.first_attempt.avoided ? 'The customer chose a safe-drop or a new slot in PulseChat before the van arrived.'
                    : trip.first_attempt.factors.map((f: any) => f.detail).join(' · ') + ' · the customer is being asked in PulseChat now'}</small>
                </div>
              ) : null}
              <div className="codes">{trip.reason_codes.length ? trip.reason_codes.map((r: string) => <span key={r} className="chip warn">{r.replaceAll('_', ' ').toLowerCase()}</span>) : <span className="chip live">no issues</span>}</div>

              <h2 className="sec">Risk {Math.round(trip.risk.R)} <small className={`tone-${bandOf(trip.risk.R, trip.risk.critical)}`}>{trip.risk.critical ? 'critical' : bandOf(trip.risk.R)}</small></h2>
              <div className="bars">
                {Object.entries<any>(trip.risk.components).map(([k, v]) => (
                  <div key={k} className="rb"><span>{NAMES[k]}</span><div className="bar"><i className={v > 0.66 ? 'crit' : v > 0.33 ? 'warn' : ''} style={{ width: `${(v ?? 0) * 100}%` }} /></div><em className="mono">{v == null ? 'n/a' : `${Math.round(v * (trip.risk.weights[k] ?? 0) * 100)} pts`}</em></div>
                ))}
              </div>

              {changes?.length ? <><h2 className="sec">Why it changed</h2><ol className="why">{changes.map((c: any) => <li key={c.to_version}><span className={c.risk_to > c.risk_from ? 'tone-high' : 'tone-routine'}>{c.risk_to > c.risk_from ? '▲' : '▼'}</span>{c.sentence}</li>)}</ol></> : null}

              <h2 className="sec">Recovery options <small className="muted">human approval required</small></h2>
              <div className="opts">
                {(trip.candidates ?? []).length === 0 && <div className="empty">No action needed — keep monitoring.</div>}
                {(trip.candidates ?? []).map((c: any) => (
                  <div key={c.candidate_id} className={`opt ${c.rank === 1 ? 'best' : ''} ${c.feasible ? '' : 'off'}`}>
                    <div className="oi">{c.feasible ? <CheckCircle2 size={16} className="tone-routine" /> : <XCircle size={16} className="tone-urgent" />}</div>
                    <div className="ot"><b>{c.rank ? `#${c.rank} ` : ''}{c.label}</b><small>ETA {ist(c.eta)} · {c.lateness_min > 0 ? `+${c.lateness_min} min` : 'on time'}{c.extra_km ? ` · +${c.extra_km} km` : ''}</small>
                      {c.cascade && <small className={`domino ${c.cascade.minutes > 0 ? 'hit' : ''}`} title="Domino View: knock-on delay this option puts on other deliveries (computed in Condense, stage E)">
                        {c.cascade.minutes > 0 ? `Knock-on: ${c.cascade.affected.join(', ')} +${Math.round(c.cascade.minutes)} min` : 'No knock-on for other deliveries'}</small>}
                      {!c.feasible && <small className="tone-urgent">{c.constraint_checks.filter((x: any) => !x.ok).map((x: any) => `${x.code}: ${x.detail}`).join(' · ')}</small>}</div>
                    {c.feasible && <button className="btn primary" disabled={busy} onClick={() => approve(c)}>Approve</button>}
                  </div>
                ))}
              </div>

              <h2 className="sec">Route on real roads</h2>
              <button className="btn" onClick={compare}><GitCompareArrows size={16} />Compare live routes</button>
              {note && <p className="note">{note}</p>}
              {cmp && (
                <div className="routes">
                  {cmp.routes.map((r: any) => (
                    <div key={r.id} className={`route ${r.recommended ? 'best' : ''}`}>
                      <div><b><Route size={14} /> {r.label}{r.recommended ? ' · recommended' : ''}</b><small>{r.distance_km} km · {r.live_min} min live ({r.free_flow_min} free-flow){r.arrival_soc_pct != null ? ` · ${r.arrival_soc_pct}% at arrival` : ''}</small>
                        {r.conditions.map((x: string) => <small key={x} className="tone-high"><AlertTriangle size={12} /> {x}</small>)}</div>
                      <div className="nav">
                        <a className="btn" href={r.nav.google} target="_blank" rel="noreferrer">Google Maps <ExternalLink size={13} /></a>
                        <a className="btn" href={r.nav.waze} target="_blank" rel="noreferrer">Waze</a>
                      </div>
                    </div>
                  ))}
                  <small className="muted">{cmp.attribution}</small>
                </div>
              )}
            </>
          )}
        </aside>
      </div>
    </Shell>
  )
}
