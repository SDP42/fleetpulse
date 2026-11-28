// "Condense core": the pipeline as an object. Six stage rings (A–F) whose brightness follows the transform's own
// pipeline.metrics; particles in topic colours stream in from four input topics and out to five outputs at the live
// message rate seen on the WebSocket; rejects drop out red. Data drives intensity; motion speed stays constant.
import { Html } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { onLive } from './api'

const STAGES = ['A', 'B', 'C', 'D', 'E', 'F']
const IN = ['#6cb6ff', '#ffb020', '#3ee6c1', '#7dd3fc']
const OUT = ['#e8eef3', '#ff5468', '#8b7bff', '#f472b6']
const MAX = 360

type Pt = { curve: THREE.CatmullRomCurve3; t0: number; dur: number; color: THREE.Color; alive: boolean }

function curves() {
  // inputs rise from below-left, outputs leave above-right: fits a portrait or a landscape frame
  const ins = IN.map((_, i) => new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.3 + i * 0.25, -2.6, 0.4 - i * 0.3), new THREE.Vector3(-1.6 + i * 0.2, -1.3, 0.2), new THREE.Vector3(-0.6 + i * 0.12, -0.35, 0), new THREE.Vector3(0, 0, 0)]))
  const outs = OUT.map((_, i) => new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.6 - i * 0.1, 0.4, 0), new THREE.Vector3(1.5 - i * 0.15, 1.3, -0.2), new THREE.Vector3(2.3 - i * 0.25, 2.6, 0.4 - i * 0.3)]))
  const reject = new THREE.CatmullRomCurve3([new THREE.Vector3(0.2, -0.2, 0), new THREE.Vector3(1.0, -1.1, 0.3), new THREE.Vector3(1.6, -2.7, 0.6)])
  return { ins, outs, reject }
}

function Streams({ queue }: { queue: React.MutableRefObject<number[]> }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const pts = useRef<Pt[]>([])
  const { ins, outs, reject } = useMemo(curves, [])
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const hidden = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), [])
  useEffect(() => { // create the per-instance colour buffer before the first draw so the shader compiles with it
    const im = mesh.current
    if (!im) return
    const white = new THREE.Color('#ffffff')
    for (let k = 0; k < MAX; k++) { im.setMatrixAt(k, hidden); im.setColorAt(k, white) }
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
  }, [])
  useFrame(({ clock }) => {
    const now = clock.elapsedTime
    // spawn: kinds 0 = input, 1 = output, 2 = reject
    let spawned = 0
    while (queue.current.length && pts.current.length < MAX && spawned++ < 2) { // ≤2 per frame: a stream, not clumps
      const k = queue.current.shift()!
      const i = Math.floor(Math.random() * 4)
      pts.current.push(k === 2 ? { curve: reject, t0: now, dur: 1.4, color: new THREE.Color('#ff5468'), alive: true }
        : k === 1 ? { curve: outs[i], t0: now, dur: 1.6 + Math.random() * 0.4, color: new THREE.Color(OUT[i]), alive: true }
          : { curve: ins[i], t0: now, dur: 1.6 + Math.random() * 0.4, color: new THREE.Color(IN[i]), alive: true })
    }
    queue.current.length = Math.min(queue.current.length, 40)
    const im = mesh.current
    if (!im) return
    let n = 0
    pts.current = pts.current.filter((p) => now - p.t0 < p.dur)
    for (const p of pts.current) {
      const f = (now - p.t0) / p.dur
      const v = p.curve.getPointAt(Math.min(1, f))
      const s = 0.05 * (f > 0.85 ? (1 - f) / 0.15 : 1) + 0.01
      m4.makeScale(s / 0.05, s / 0.05, s / 0.05).setPosition(v)
      im.setMatrixAt(n, m4)
      im.setColorAt(n, p.color)
      n++
    }
    for (let k = n; k < MAX; k++) im.setMatrixAt(k, hidden)
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined as any, undefined as any, MAX]}>
      <sphereGeometry args={[0.05, 10, 10]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  )
}

function Rings({ heat }: { heat: Record<string, number> }) {
  const g = useRef<THREE.Group>(null)
  useFrame((_, dt) => { if (g.current) g.current.rotation.y += dt * 0.35 })
  return (
    <group ref={g} rotation={[0.25, 0, 0]} scale={0.82}>
      {STAGES.map((s, i) => (
        <mesh key={s} position={[0, (i - 2.5) * 0.24, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.95 - Math.abs(i - 2.5) * 0.06, 0.03, 12, 96]} />
          <meshStandardMaterial color="#8b7bff" emissive="#8b7bff" emissiveIntensity={0.35 + (heat[s] ?? 0) * 1.6} toneMapped={false} />
        </mesh>
      ))}
      <mesh><sphereGeometry args={[0.38, 32, 32]} /><meshStandardMaterial color="#2a2160" emissive="#6c5cff" emissiveIntensity={0.55} roughness={0.3} /></mesh>
    </group>
  )
}

export default function CondenseCore({ metrics, label }: { metrics?: any; label?: string }) {
  const queue = useRef<number[]>([])
  const [eps, setEps] = useState(0)
  const count = useRef({ n: 0, t: performance.now() })
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  useEffect(() => onLive((m) => {
    count.current.n++
    const kind = m.type === 'input' ? 0 : m.type === 'rejected' ? 2 : ['trip', 'alert', 'partner', 'pipeline', 'hazard'].includes(m.type) ? 1 : -1
    if (kind >= 0 && queue.current.length < 60) queue.current.push(kind)
    const now = performance.now()
    if (now - count.current.t > 1000) { setEps(count.current.n / ((now - count.current.t) / 1000)); count.current = { n: 0, t: now } }
  }), [])
  // stage heat = share of the busiest stage's output in the last metrics window (from the transform itself)
  const heat = useMemo(() => {
    const st = metrics?.stages ?? {}
    const outs = STAGES.map((s) => st[s]?.out ?? 0)
    const mx = Math.max(1, ...outs)
    return Object.fromEntries(STAGES.map((s, i) => [s, outs[i] / mx]))
  }, [metrics?.seq])
  return (
    <Canvas dpr={[1, 1.5]} frameloop={reduce ? 'demand' : 'always'} camera={{ position: [0, 1.1, 7.2], fov: 40 }} gl={{ antialias: true }}>
      <color attach="background" args={['#0b1118']} />
      <ambientLight intensity={0.4} />
      <pointLight position={[2, 3, 4]} intensity={18} color="#b3a8ff" />
      <group position={[0, -0.9, 0]}>
        <Rings heat={heat} />
        {!reduce && <Streams queue={queue} />}
      </group>
      <Html position={[0, -2.55, 0]} center>
        <div style={{ font: '600 12px ui-monospace, Menlo, monospace', color: '#b3a8ff', whiteSpace: 'nowrap', textShadow: '0 1px 8px #000' }}>
          {label ?? 'fleetpulse-processor'} · {eps.toFixed(0)} records/s on this screen
        </div>
      </Html>
      <EffectComposer multisampling={0}>
        <Bloom intensity={0.9} luminanceThreshold={0.55} mipmapBlur />
        <Vignette offset={0.25} darkness={0.75} />
      </EffectComposer>
    </Canvas>
  )
}
