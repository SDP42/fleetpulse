import './styles/cockpit.css'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { DemoMode } from './apps/kit/DemoMode'

// Landing (unchanged) at "/"; persona apps are separate lazy chunks so the 3D landing bundle stays as it was.
const Landing = lazy(() => import('./LandingRoute'))
const Hub = lazy(() => import('./apps/pages/Hub'))
const Command = lazy(() => import('./apps/pages/Command'))
const Ops = lazy(() => import('./apps/pages/Ops'))
const Driver = lazy(() => import('./apps/pages/Driver'))
const Track = lazy(() => import('./apps/pages/Track'))
const Fleet = lazy(() => import('./apps/pages/Fleet'))
const Yard = lazy(() => import('./apps/pages/Yard'))
const Energy = lazy(() => import('./apps/pages/Energy'))
const Safety = lazy(() => import('./apps/pages/Safety'))
const City = lazy(() => import('./apps/pages/City'))
const Insights = lazy(() => import('./apps/pages/Insights'))
const WarRoom = lazy(() => import('./apps/pages/WarRoom'))
const Exchange = lazy(() => import('./apps/pages/Exchange'))
const Xray = lazy(() => import('./apps/pages/Xray'))
const Clone = lazy(() => import('./clones'))
const Theatre = lazy(() => import('./apps/pages/Theatre'))
const Flow = lazy(() => import('./apps/pages/Flow'))
const Quality = lazy(() => import('./apps/pages/Quality'))
const Notary = lazy(() => import('./apps/pages/Notary'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <DemoMode />
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/hub" element={<Hub />} />
          <Route path="/command" element={<Command />} />
          <Route path="/ops" element={<Ops />} />
          <Route path="/driver" element={<Driver />} />
          <Route path="/track" element={<Track />} />
          <Route path="/track/:token" element={<Track />} />
          <Route path="/fleet" element={<Fleet />} />
          <Route path="/yard" element={<Yard />} />
          <Route path="/energy" element={<Energy />} />
          <Route path="/safety" element={<Safety />} />
          <Route path="/city" element={<City />} />
          <Route path="/insights" element={<Insights />} />
          <Route path="/warroom" element={<WarRoom />} />
          <Route path="/exchange" element={<Exchange />} />
          <Route path="/xray" element={<Xray />} />
          <Route path="/c/:name" element={<Clone />} />
          <Route path="/theatre" element={<Theatre />} />
          <Route path="/flow" element={<Flow />} />
          <Route path="/quality" element={<Quality />} />
          <Route path="/notary" element={<Notary />} />
          <Route path="*" element={<Navigate to="/hub" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
)
