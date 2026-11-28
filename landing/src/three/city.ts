import * as THREE from 'three'

/** Deterministic PRNG so the city looks identical on every load (seeded synthetic world). */
export function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const GRID = 22
export const BLOCK = 4.2

export type Building = { x: number; z: number; w: number; d: number; h: number; glow: number }

export function makeBuildings(seed = 1728): Building[] {
  const rnd = mulberry32(seed)
  const out: Building[] = []
  for (let i = -GRID; i <= GRID; i++) {
    for (let j = -GRID; j <= GRID; j++) {
      // leave streets every 3rd row/col and a river channel
      if (i % 3 === 0 || j % 3 === 0) continue
      const river = Math.abs(j * BLOCK - Math.sin(i * 0.25) * 9 - 6) < 5
      if (river) continue
      const dist = Math.hypot(i, j)
      const core = Math.max(0, 1 - dist / 16)
      const h = 0.6 + rnd() * 2.2 + core * core * (6 + rnd() * 14)
      out.push({
        x: i * BLOCK + (rnd() - 0.5) * 0.6,
        z: j * BLOCK + (rnd() - 0.5) * 0.6,
        w: BLOCK * (0.55 + rnd() * 0.3),
        d: BLOCK * (0.55 + rnd() * 0.3),
        h,
        glow: rnd(),
      })
    }
  }
  return out
}

/** Delivery routes drawn along the street grid, as smooth curves. */
export function makeRoutes(): THREE.CatmullRomCurve3[] {
  const s = BLOCK * 3
  const pts = (arr: [number, number][]) =>
    new THREE.CatmullRomCurve3(arr.map(([x, z]) => new THREE.Vector3(x * s, 0.08, z * s)), false, 'centripetal', 0.2)
  return [
    pts([[-6, -5], [-3, -5], [-3, -2], [0, -2], [0, 1], [3, 1], [3, 4], [6, 4]]),
    pts([[-6, 3], [-4, 3], [-4, 0], [-1, 0], [-1, -3], [2, -3], [2, -6]]),
    pts([[6, -4], [4, -4], [4, -1], [1, -1], [1, 2], [-2, 2], [-2, 5], [-5, 5]]),
    pts([[-5, -6], [-5, -1], [-2, -1], [-2, 3], [0, 3], [0, 6]]),
    pts([[5, 6], [5, 2], [2, 2], [2, -2], [5, -2], [5, -6]]),
  ]
}

/** Route index that carries the at-risk delivery (DL-17 on EV-07). */
export const RISK_ROUTE = 1
