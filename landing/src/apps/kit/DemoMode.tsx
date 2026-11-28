// ?demo=1 — recording mode (UI-UX-SPEC §7). A guided tour across the experiences with captions, a beat indicator,
// cursor hidden after 1 s idle, and keys: → next beat, ← previous, T trigger the cascade, R restart the narrated run.
// Captions on the live beats come from the narrated demo director, whose numbers are read from the running pipeline.
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { post, useLive } from '../api'
import { pushToast } from './index'

const BEATS: [string, string][] = [
  ['/hub?demo=1', 'Mumbai, 10:00. 41 delivery vans. One Condense pipeline fuses every signal into one decision per delivery.'],
  ['/xray?demo=1', 'Inside Condense: validate, enrich, window, score, route. Every dot is a real record; bad data goes to the dead-letter topic.'],
  ['/ops?trip=TR-09&demo=1', 'DL-17 on EV-07: one explainable risk, points per cause, and feasible fixes a person approves.'],
  ['/theatre?demo=1', 'One stream, a whole city: the charger, the dealer, the insurer, the shipper, the customer, the ward. Press T.'],
  ['/c/voltgrid?demo=1', 'A partner answers back. The reply travels through Condense again and changes the van’s options.'],
  ['/c/pulsechat?demo=1', 'The customer hears first, with an honest window, and chooses: keep, later, or safe-drop.'],
  ['/c/wardroom?demo=1', 'Vans slowing in rain become an anonymised flood sensor for the city. Closing a road re-plans every delivery.'],
  ['/city?demo=1', 'All data synthetic or openly licensed. Partners are sandbox clones. Built in 48 hours on Condense.'],
]

export const isDemo = () => typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo')

/** Mounted everywhere; only opens the live socket when ?demo is present (the landing page stays socket-free). */
export function DemoMode() {
  const loc = useLocation()
  return new URLSearchParams(loc.search).has('demo') ? <DemoBar /> : null
}

function DemoBar() {
  const loc = useLocation()
  const nav = useNavigate()
  const live = useLive()
  const on = true
  const idx = Math.max(0, BEATS.findIndex(([p]) => p.split('?')[0] === loc.pathname))
  const [idle, setIdle] = useState(false)

  useEffect(() => {
    if (!on) return
    let t = setTimeout(() => setIdle(true), 1000)
    const move = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), 1000) }
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'ArrowRight') nav(BEATS[Math.min(BEATS.length - 1, idx + 1)][0])
      else if (e.key === 'ArrowLeft') nav(BEATS[Math.max(0, idx - 1)][0])
      else if (e.key.toLowerCase() === 't') {
        Promise.all([post('/api/lab/inject', { kind: 'battery_overheat', target: 'EV-07', value: 62 }), post('/api/lab/inject', { kind: 'harsh_braking', target: 'EV-07' }),
          post('/api/lab/inject', { kind: 'flood', target: 'HS-KURLA-LBS' })]).then(() => pushToast('Triggered: EV-07 overheats, brakes hard; LBS Marg floods')).catch(() => {})
      } else if (e.key.toLowerCase() === 'r') post('/api/ops/demo/start').then(() => pushToast('Narrated run restarted')).catch(() => {})
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('keydown', key)
    return () => { clearTimeout(t); window.removeEventListener('mousemove', move); window.removeEventListener('keydown', key) }
  }, [on, idx])
  useEffect(() => { document.documentElement.classList.toggle('demo-idle', on && idle) }, [on, idle])

  if (!on) return null
  const n = live.narration
  const caption = n && !n.done && n.caption ? n.caption : BEATS[idx][1]
  return (
    <div className="demo-bar" role="status" aria-live="polite">
      <span className="demo-beat">{idx + 1}/{BEATS.length}</span>
      <span className="demo-cap">{caption}</span>
      <span className="demo-keys">← → beats · T trigger · R restart</span>
    </div>
  )
}
