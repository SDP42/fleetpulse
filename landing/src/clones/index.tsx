// /c/:name — the sandbox clone ecosystem. Each clone is a lazy chunk.
import { lazy, Suspense } from 'react'
import { Navigate, useParams } from 'react-router-dom'

const APPS: Record<string, React.LazyExoticComponent<() => React.JSX.Element>> = {
  voltgrid: lazy(() => import('./apps/VoltGrid')),
  servicebay: lazy(() => import('./apps/ServiceBay')),
  shieldsure: lazy(() => import('./apps/ShieldSure')),
  quickkart: lazy(() => import('./apps/QuickKart')),
  pulsechat: lazy(() => import('./apps/PulseChat')),
  wardroom: lazy(() => import('./apps/WardRoom')),
  eway: lazy(() => import('./apps/EWay')),
}
export const CLONE_LIST = [
  ['voltgrid', 'VoltGrid', 'Charge-point operator'], ['servicebay', 'ServiceBay', 'Dealer workshop'], ['shieldsure', 'ShieldSure', 'Insurer claims'],
  ['quickkart', 'QuickKart', 'Shipper SLA'], ['pulsechat', 'PulseChat', 'Customer chat'], ['wardroom', 'Ward War-Room', 'City control room'], ['eway', 'eWay Sandbox', 'E-way bill'],
] as const

export default function CloneRoute() {
  const { name = '' } = useParams()
  const App = APPS[name]
  if (!App) return <Navigate to="/hub" replace />
  return <Suspense fallback={null}><App /></Suspense>
}
