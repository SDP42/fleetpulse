import { useCallback, useEffect, useState } from 'react'
import { Cursor } from './components/Cursor'
import { Ecosystem } from './components/Ecosystem'
import { Hero } from './components/Hero'
import { Launch } from './components/Launch'
import { Nav } from './components/Nav'
import { Pipeline } from './components/Pipeline'
import { Portal } from './components/Portal'
import { Preloader } from './components/Preloader'
import { Problem } from './components/Problem'
import { RiskLab } from './components/RiskLab'
import { Scenario } from './components/Scenario'
import { initSmoothScroll, stopScroll } from './lib/scroll'
import { Stage } from './three/Stage'
import './sections.css'

/** The control room lives at /app/ (served by the FastAPI backend). */
const APP_URL = import.meta.env.VITE_APP_URL ?? '/app/'

export default function App() {
  const [ready, setReady] = useState(false)
  const [portal, setPortal] = useState(false)

  useEffect(() => {
    initSmoothScroll()
  }, [])

  const done = useCallback(() => setReady(true), [])

  const launch = useCallback(() => {
    setPortal(true)
    stopScroll(true)
    setTimeout(() => {
      window.location.href = APP_URL
    }, 1700)
  }, [])

  return (
    <>
      <Preloader onDone={done} />
      <Cursor />
      <Stage />
      <Nav onLaunch={launch} />
      <main>
        <Hero ready={ready} />
        <Problem />
        <Pipeline />
        <RiskLab />
        <Scenario />
        <Ecosystem />
        <Launch onLaunch={launch} />
      </main>
      <Portal open={portal} />
    </>
  )
}
