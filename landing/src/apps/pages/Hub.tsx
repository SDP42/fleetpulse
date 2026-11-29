// /hub: City at a glance. Left: the machined Condense instrument, live, with the headline readouts. Right: one
// instrument per app (odometer readout, trend trace, what you do there), then the partner ecosystem and experiences.
import { ArrowUpRight, Fingerprint, Network, ScanLine, ShieldCheck, Theater } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { PERSONAS, Shell } from '../Shell'
import { usePoll } from '../api'
import { Readout } from '../kit'
import { SceneGuard } from '../kit/SceneGuard'
import { Spark } from '../ui'
import SpotlightCard from '../../reactbits/SpotlightCard'
import { BRANDS, Mark } from '../../clones/CloneShell'
import { CLONE_LIST } from '../../clones'
import './hub.css'

const CondenseCore = lazy(() => import('../CondenseCore'))

const GROUPS: [string, string, string[]][] = [
  ['Run the operation', 'Supervisors, dispatchers and planners at the hub', ['/command', '/ops', '/yard', '/energy', '/fleet']],
  ['In the field', 'The driver in the van and the customer at the door', ['/driver', '/track']],
  ['Oversight', 'Safety, the city and the people who report on all of it', ['/safety', '/city', '/insights']],
]

/** Keep a short history per key for the tile trend traces. */
function useHistMap(values: Record<string, number | null | undefined>, n = 24) {
  const ref = useRef<Record<string, number[]>>({})
  const [, tick] = useState(0)
  const sig = JSON.stringify(values)
  useEffect(() => {
    for (const [k, v] of Object.entries(values)) if (v != null && !Number.isNaN(v)) ref.current[k] = [...(ref.current[k] ?? []), v].slice(-n)
    tick((x) => x + 1)
  }, [sig])
  return ref.current
}

export default function Hub() {
  const { data: issues } = usePoll<any>('/api/command/issues', 5000)
  const { data: fleet } = usePoll<any>('/api/runs/current/fleet', 5000)
  const { data: health } = usePoll<any>('/api/health', 5000)
  const { data: city } = usePoll<any>('/api/city/live', 60000)
  const { data: pipe } = usePoll<any>('/api/pipeline/live', 4000)
  const { data: clones } = usePoll<any>('/api/clones', 6000)
  const trips: any[] = fleet?.trips ?? []
  const late = trips.filter((t) => t.lateness_min > 0).length
  const atRisk = trips.filter((t) => t.risk?.R >= 60).length
  const evs = (fleet?.vehicles ?? []).filter((v: any) => v.type === 'ev')
  const lowEv = evs.filter((v: any) => (v.soc_pct ?? 100) < 25).length
  const zones = Object.values<any>(fleet?.zones ?? {})
  const fullBays = zones.filter((z) => (z.occupied ?? 0) + (z.held ?? 0) >= (z.capacity ?? 1)).length
  const ev07 = trips.find((t) => t.vehicle_id === 'EV-07')
  const KPI: Record<string, [number | null | undefined, string]> = {
    '/command': [issues?.open, 'open issues'],
    '/ops': [late, 'running late'],
    '/yard': [fullBays, 'bays full'],
    '/energy': [lowEv, 'EVs below 25 %'],
    '/fleet': [fleet?.vehicles?.length, 'vans monitored'],
    '/driver': [ev07?.lateness_min != null ? Math.max(0, Math.round(ev07.lateness_min)) : null, 'min late, EV-07'],
    '/track': [trips.length, 'live tracking links'],
    '/safety': [trips.filter((t) => (t.risk?.components?.S ?? 0) > 0.3).length, 'safety patterns'],
    '/city': [city?.air?.us_aqi, 'US AQI now'],
    '/insights': [trips.length ? Math.round(100 * (1 - late / trips.length)) : null, '% on time'],
  }
  const caution: Record<string, boolean> = { '/ops': late > 0, '/energy': lowEv > 0, '/yard': fullBays > 0, '/command': (issues?.urgent ?? 0) > 0 }
  const hist = useHistMap(Object.fromEntries(Object.entries(KPI).map(([k, v]) => [k, v[0]])))
  const st = pipe?.status ?? health?.pipeline

  return (
    <Shell theme="ops" title="City at a glance">
      <div className="hb2">
        <section className="hb2-hero" aria-label="The Condense pipeline, live">
          <SceneGuard fallback={<div className="hb2-core-fallback" />}><Suspense fallback={<div className="hb2-core-fallback" />}><CondenseCore metrics={pipe?.metrics?.payload} /></Suspense></SceneGuard>
          <div className="hb2-hero-text">
            <h1>One stream.<br />A whole city.</h1>
            <p>Every instrument on the right reads this same Condense pipeline: GPS, vehicle health, battery, roads, bays, chargers and live weather, fused into one decision per delivery.</p>
            <dl className="hb2-stats">
              <div><dt>Vans</dt><dd><Readout value={fleet?.vehicles?.length} /></dd></div>
              <div><dt>Deliveries</dt><dd><Readout value={fleet ? trips.length : null} /></dd></div>
              <div className={atRisk ? 'warn' : ''}><dt>At risk</dt><dd><Readout value={fleet ? atRisk : null} /></dd></div>
              <Link to="/xray" className={`chip pipe-pill ${st?.state ?? 'local'}`} title={st?.reason}><i />{st?.label ?? '…'}</Link>
            </dl>
          </div>
        </section>

        <div className="hb2-side">
          {GROUPS.map(([g, sub, paths]) => (
            <section key={g} className="hb2-group" aria-labelledby={`g-${g}`}>
              <header><h2 id={`g-${g}`}>{g}</h2><p>{sub}</p></header>
              <div className="hb2-tiles">
                {paths.map((p) => {
                  const x = PERSONAS.find((q) => q.to === p)!
                  const [v, unit] = KPI[p]
                  return (
                    <SpotlightCard key={p} className={`hb2-card ${caution[p] ? 'caution' : ''}`} spotlightColor="#cfd8df" intensity={0.07} borderGlow={0.35} spotlightSize={220} proximity={40} flare={false}>
                      <Link to={p} className="hb2-tile">
                        <span className="hb2-t-top"><x.icon size={15} strokeWidth={1.75} /><b>{x.label}</b><ArrowUpRight size={14} className="hb2-go" /></span>
                        <span className="hb2-kpi"><Readout value={v} /><small>{unit}</small></span>
                        <Spark data={hist[p] ?? []} w={160} h={20} color={caution[p] ? 'var(--warn)' : 'var(--sel)'} fill={false} />
                        <span className="hb2-job">{x.job}</span>
                      </Link>
                    </SpotlightCard>
                  )
                })}
              </div>
            </section>
          ))}

          <section className="hb2-group" aria-labelledby="g-eco">
            <header><h2 id="g-eco">The ecosystem</h2><p>Fictional sandbox companies, each its own consumer of the stream</p></header>
            <div className="hb2-clones">
              {CLONE_LIST.map(([n, brand, cat]) => {
                const c = clones?.clones?.find((x: any) => x.name === n)
                return (
                  <Link key={n} to={`/c/${n}`} className="hb2-clone" style={{ ['--brand' as any]: BRANDS[n].color }}>
                    <Mark name={n} size={24} /><span><b>{brand}</b><small>{cat}</small></span>
                    <em className={c?.open ? 'on' : ''}>{c ? `${c.open} new` : '…'}</em>
                  </Link>
                )
              })}
            </div>
          </section>

          <section className="hb2-group" aria-labelledby="g-exp">
            <header><h2 id="g-exp">The stream itself</h2><p>Condense transforms, topics and proofs, live</p></header>
            <div className="hb2-exp">
              {([
                ['/flow', Network, 'Pipeline canvas', 'Every source, topic, transform and consumer group as one live graph. Export it as a PNG.'],
                ['/xray', ScanLine, 'Pipeline X-Ray', 'Every record through stages A to F, live, with offsets and consumer lag.'],
                ['/quality', ShieldCheck, 'Data quality', 'Dead-letter scorecards and schema-drift alerts from the fleetpulse-quality transform.'],
                ['/notary', Fingerprint, 'Notary chain', 'Merkle-sealed checkpoints over every decision. Verify one, or run the tamper drill.'],
                ['/theatre', Theater, 'Ecosystem Theatre', 'Trigger one incident and watch every partner react through Condense.'],
              ] as const).map(([to, Icon, t, d]) => (
                <Link key={to} to={to} className="hb2-x"><Icon size={18} strokeWidth={1.75} /><b>{t}</b><ArrowUpRight size={15} className="hb2-go" /><small>{d}</small></Link>
              ))}
            </div>
          </section>
        </div>
      </div>
    </Shell>
  )
}
