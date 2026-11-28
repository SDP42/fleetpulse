// Shared adapter: fleet projection + live positions → City Twin data and risk-tagged vans.
import { useMemo, useState } from 'react'
import { bandOf } from '../api'
import type { Van } from '../MapView'
import type { TwinData, TwinLayers } from './useTwin'

export const demoMode = () => typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo')

export function useTwinData(fleet: any, live: any, opts: { corridor?: [number, number][] | null } = {}) {
  const [layers, setLayers] = useState<TwinLayers>({ trails: true, hex: true, infra: true, hazards: true })
  const trips: any[] = fleet?.trips ?? []
  const byVan = useMemo(() => new Map(trips.map((t) => [t.vehicle_id, t])), [fleet?.as_of])
  const vans: Van[] = (live?.vehicles ?? []).map((v: any) => {
    const t = byVan.get(v.vehicle_id)
    return { ...v, tone: t ? bandOf(t.risk.R, t.risk.critical) : 'routine', risk: t?.risk.R }
  })
  const twin: TwinData = useMemo(() => ({
    layers,
    stations: Object.values<any>(fleet?.stations ?? {}).map((s) => ({ id: s.station_id, lat: s.lat, lon: s.lon, queue: s.queue_count ?? 0,
      ports: s.total_ports ?? 1, occupied: s.occupied_ports ?? 0, status: s.status, reliability: s.reliability_score })),
    bays: Object.values<any>(fleet?.zones ?? {}).map((z) => ({ id: z.zone_id, lat: z.lat, lon: z.lon, occupied: (z.occupied ?? 0) + (z.held ?? 0),
      capacity: z.capacity ?? 1, wait: z.expected_wait_min })),
    hazards: (live?.hazards ?? []).map((h: any) => ({ id: h.id, lat: h.lat, lon: h.lon, confidence: h.confidence, radius_m: 700 })),
    corridor: opts.corridor ?? null,
    orbit: demoMode(),
  }), [fleet?.as_of, live?.hazards?.length, layers, opts.corridor])
  return { vans, twin, layers, setLayers }
}
