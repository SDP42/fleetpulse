import Lenis from 'lenis'

/** Global scroll state shared between DOM sections and the WebGL camera rig. */
export const scroll = { progress: 0, velocity: 0, y: 0 }

let lenis: Lenis | null = null

export function initSmoothScroll() {
  if (lenis) return lenis
  lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, smoothWheel: true })
  lenis.on('scroll', (l: Lenis) => {
    scroll.progress = l.limit > 0 ? l.scroll / l.limit : 0
    scroll.velocity = l.velocity
    scroll.y = l.scroll
  })
  const raf = (t: number) => {
    lenis?.raf(t)
    requestAnimationFrame(raf)
  }
  requestAnimationFrame(raf)
  return lenis
}

export function scrollToId(id: string) {
  const el = document.getElementById(id)
  if (el && lenis) lenis.scrollTo(el, { offset: -40, duration: 1.6 })
}

export function stopScroll(stop: boolean) {
  if (!lenis) return
  if (stop) lenis.stop()
  else lenis.start()
}
