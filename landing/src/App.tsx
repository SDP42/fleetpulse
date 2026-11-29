import { useCallback, useEffect } from 'react'
import { Ecosystem } from './components/Ecosystem'
import { Hero } from './components/Hero'
import { Launch } from './components/Launch'
import { Nav } from './components/Nav'
import { Pipeline } from './components/Pipeline'
import { Problem } from './components/Problem'
import { RiskLab } from './components/RiskLab'
import { Scenario } from './components/Scenario'
import { initSmoothScroll } from './lib/scroll'
import { Stage } from './three/Stage'
import './sections.css'

/** The control room's front door (the persona apps live on the same Vite app). */
const APP_URL = import.meta.env.VITE_APP_URL ?? '/hub'

export default function App() {
  useEffect(() => {
    initSmoothScroll()
  }, [])
  const launch = useCallback(() => {
    window.location.href = APP_URL
  }, [])
  return (
    <>
      <Stage />
      <Nav onLaunch={launch} />
      <main>
        <Hero onLaunch={launch} />
        <Problem />
        <Pipeline />
        <RiskLab />
        <Scenario />
        <Ecosystem />
        <Launch onLaunch={launch} />
      </main>
    </>
  )
}
