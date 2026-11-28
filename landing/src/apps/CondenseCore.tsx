// "Condense core": the fleetpulse-processor transform as a machined instrument. Six anodised stage modules (A-F) sit
// on a graphite plate around a glass conduit; four steel feeder lines bring the input topics in, five carry the
// outputs away. Every record seen on the live WebSocket travels the real path as a small solid capsule in its
// topic colour; rejects leave through a chute at stage B. Stage status lamps follow the transform's own
// pipeline.metrics. Physically based materials, studio light from procedural light-formers, contact shadow, no bloom.
import { ContactShadows, Environment, Lightformer, RoundedBox } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { onLive } from './api'

const STAGES: [string, string][] = [['A', 'ingest'], ['B', 'validate'], ['C', 'enrich'], ['D', 'window'], ['E', 'risk'], ['F', 'route']]
// topic colours from the cockpit token set (raw.vehicle, raw.ops, raw.infra, raw.context | state, alerts, workflow, ml, rejected)
const IN = ['#7aa7d6', '#c9b37e', '#6cc4a4', '#8fb8c9']
const OUT = ['#e6e9e4', '#f0524f', '#e05ad6', '#d68fb4', '#e6e9e4']
const MAX = 320
const X0 = -2.7, X1 = 2.7 // conduit ends
const SX = (i: number) => X0 + 0.45 + i * ((X1 - X0 - 0.9) / 5)

type Rec = { curve: THREE.Curve<THREE.Vector3>; t0: number; dur: number; color: THREE.Color }

function buildPaths() {
  const feeders = IN.map((_, i) => {
    const z = -0.9 + i * 0.6
    return [new THREE.Vector3(-4.9, 0.55, z * 1.6), new THREE.Vector3(-4.1, 0.55, z * 1.2), new THREE.Vector3(-3.35, 0.55, z * 0.35), new THREE.Vector3(X0, 0.55, 0)]
  })
  const outs = OUT.map((_, i) => {
    const z = -1.0 + i * 0.5
    return [new THREE.Vector3(X1, 0.55, 0), new THREE.Vector3(3.35, 0.55, z * 0.35), new THREE.Vector3(4.1, 0.55, z * 1.2), new THREE.Vector3(4.9, 0.55, z * 1.6)]
  })
  const conduit = Array.from({ length: 7 }, (_, k) => new THREE.Vector3(X0 + ((X1 - X0) * (k + 1)) / 8, 0.55, 0))
  const routes = feeders.map((f) => outs.map((o) => new THREE.CatmullRomCurve3([...f, ...conduit, ...o], false, 'centripetal', 0.2)))
  const rejects = feeders.map((f) => new THREE.CatmullRomCurve3([...f, new THREE.Vector3(SX(1) - 0.2, 0.55, 0), new THREE.Vector3(SX(1), 0.36, 0.05),
    new THREE.Vector3(SX(1) + 0.05, 0.1, 0.62), new THREE.Vector3(SX(1) + 0.1, 0.05, 1.25)], false, 'centripetal', 0.3))
  return { feeders, outs, routes, rejects }
}

function Pipes({ feeders, outs }: { feeders: THREE.Vector3[][]; outs: THREE.Vector3[][] }) {
  const geos = useMemo(() => [...feeders, ...outs].map((p) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, false, 'centripetal', 0.2), 64, 0.028, 12, false)), [feeders, outs])
  return (
    <group>
      {geos.map((g, i) => <mesh key={i} geometry={g} castShadow><meshStandardMaterial color="#8a939b" metalness={0.92} roughness={0.28} /></mesh>)}
      {/* flanges where the lines meet the conduit */}
      {[X0 - 0.12, X1 + 0.12].map((x) => (
        <mesh key={x} position={[x, 0.55, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.15, 0.15, 0.1, 40]} />
          <meshStandardMaterial color="#9aa3ab" metalness={0.95} roughness={0.22} />
        </mesh>
      ))}
    </group>
  )
}

/** Printed legend for a module face (B612, drawn once the face is loaded): reads as silk-screen, not a floating label. */
function useLegend(letter: string, name: string) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 360
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    const draw = () => {
      const g = c.getContext('2d')!
      g.fillStyle = '#3a434b'
      g.fillRect(0, 0, 256, 360)
      g.strokeStyle = '#4a545d'
      g.lineWidth = 3
      g.strokeRect(14, 14, 228, 332)
      g.fillStyle = '#eef1ec'
      g.textAlign = 'center'
      g.font = '700 150px B612, sans-serif'
      g.fillText(letter, 128, 200)
      g.fillStyle = '#aab2b9'
      g.font = '400 30px B612, sans-serif'
      g.fillText(name.toUpperCase(), 128, 286)
      t.needsUpdate = true
    }
    draw()
    document.fonts?.load('700 150px B612').then(draw).catch(() => {})
    return t
  }, [letter, name])
  return tex
}

function Stage({ i, letter, name, heat }: { i: number; letter: string; name: string; heat: number }) {
  const lamp = useRef<THREE.MeshStandardMaterial>(null)
  const legend = useLegend(letter, name)
  const target = 0.25 + heat * 2.2
  useFrame((_, dt) => { if (lamp.current) lamp.current.emissiveIntensity += (target - lamp.current.emissiveIntensity) * Math.min(1, dt * 4) })
  const x = SX(i)
  return (
    <group position={[x, 0, 0]}>
      <RoundedBox args={[0.56, 0.82, 0.86]} radius={0.05} smoothness={4} position={[0, 0.53, 0]} castShadow receiveShadow>
        <meshPhysicalMaterial color="#2c343a" metalness={0.82} roughness={0.34} clearcoat={0.5} clearcoatRoughness={0.4} />
      </RoundedBox>
      {/* machined face plate */}
      <mesh position={[0, 0.55, 0.433]}>
        <planeGeometry args={[0.44, 0.62]} />
        <meshStandardMaterial map={legend} metalness={0.55} roughness={0.5} />
      </mesh>
      {/* status lamp: brightness = share of this stage's output in the transform's last metrics window */}
      <mesh position={[0, 0.955, 0.2]}>
        <boxGeometry args={[0.3, 0.02, 0.06]} />
        <meshStandardMaterial ref={lamp} color="#0d2a1b" emissive="#4fd18b" emissiveIntensity={0.25} toneMapped={false} />
      </mesh>
    </group>
  )
}

function Records({ queue, routes, rejects }: { queue: React.MutableRefObject<number[]>; routes: THREE.CatmullRomCurve3[][]; rejects: THREE.CatmullRomCurve3[] }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const recs = useRef<Rec[]>([])
  const m4 = useMemo(() => new THREE.Matrix4(), [])
  const q = useMemo(() => new THREE.Quaternion(), [])
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), [])
  const hidden = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), [])
  const scl = useMemo(() => new THREE.Vector3(1, 1, 1), [])
  useEffect(() => {
    const im = mesh.current
    if (!im) return
    const w = new THREE.Color('#ffffff')
    for (let k = 0; k < MAX; k++) { im.setMatrixAt(k, hidden); im.setColorAt(k, w) }
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
  }, [])
  useFrame(({ clock }) => {
    const now = clock.elapsedTime
    let spawned = 0
    while (queue.current.length && recs.current.length < MAX && spawned++ < 2) {
      const kind = queue.current.shift()!
      const a = Math.floor(Math.random() * IN.length), b = Math.floor(Math.random() * OUT.length)
      recs.current.push(kind === 2
        ? { curve: rejects[a], t0: now, dur: 2.2, color: new THREE.Color('#f0524f') }
        : { curve: routes[a][b], t0: now, dur: 4.2 + Math.random() * 0.6, color: new THREE.Color(kind === 1 ? OUT[b] : IN[a]) })
    }
    queue.current.length = Math.min(queue.current.length, 40)
    const im = mesh.current
    if (!im) return
    recs.current = recs.current.filter((r) => now - r.t0 < r.dur)
    let n = 0
    for (const r of recs.current) {
      const f = Math.min(1, (now - r.t0) / r.dur)
      const p = r.curve.getPointAt(f)
      const tan = r.curve.getTangentAt(f)
      q.setFromUnitVectors(up, tan)
      const s = f < 0.04 ? f / 0.04 : f > 0.96 ? (1 - f) / 0.04 : 1
      scl.set(s, s, s)
      m4.compose(p, q, scl)
      im.setMatrixAt(n, m4)
      im.setColorAt(n, r.color)
      n++
    }
    for (let k = n; k < MAX; k++) im.setMatrixAt(k, hidden)
    im.instanceMatrix.needsUpdate = true
    if (im.instanceColor) im.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined as any, undefined as any, MAX]} castShadow>
      <capsuleGeometry args={[0.026, 0.07, 4, 10]} />
      <meshStandardMaterial metalness={0.1} roughness={0.35} emissive="#ffffff" emissiveIntensity={0.08} />
    </instancedMesh>
  )
}

/** Frame the instrument for any panel aspect (portrait phone to wide monitor): fit its footprint to the frame width,
 *  keep it in the lower part of the panel (the headline owns the top), and add a slow, bounded sway. */
function Rig({ still }: { still: boolean }) {
  const { camera, size } = useThree()
  const aspect = size.width / Math.max(1, size.height)
  const half = Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360)
  const dist = Math.max(9.5, 4.6 / (half * Math.min(aspect, 1.6)))
  useFrame(({ clock }) => {
    const t = still ? 0 : clock.elapsedTime * 0.1
    camera.position.set(Math.sin(t) * 0.9 + 1.2, dist * 0.42, dist)
    camera.lookAt(0, 1.35 + (aspect < 1 ? 0.5 : 0), 0)
  })
  return null
}

export default function CondenseCore({ metrics, label }: { metrics?: any; label?: string }) {
  const queue = useRef<number[]>([])
  const [eps, setEps] = useState(0)
  const count = useRef({ n: 0, t: performance.now() })
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const { feeders, outs, routes, rejects } = useMemo(buildPaths, [])
  useEffect(() => onLive((m) => {
    count.current.n++
    const kind = m.type === 'input' ? 0 : m.type === 'rejected' ? 2 : ['trip', 'alert', 'partner', 'pipeline', 'hazard'].includes(m.type) ? 1 : -1
    if (kind >= 0 && queue.current.length < 60) queue.current.push(kind)
    const now = performance.now()
    if (now - count.current.t > 1000) { setEps(count.current.n / ((now - count.current.t) / 1000)); count.current = { n: 0, t: now } }
  }), [])
  const heat = useMemo(() => {
    const st = metrics?.stages ?? {}
    const outsN = STAGES.map(([s]) => st[s]?.out ?? 0)
    const mx = Math.max(1, ...outsN)
    return Object.fromEntries(STAGES.map(([s], i) => [s, outsN[i] / mx]))
  }, [metrics?.seq])
  return (
    <div className="cc">
      <Canvas shadows dpr={[1, 2]} frameloop={reduce ? 'demand' : 'always'} camera={{ position: [2.4, 3.6, 10.4], fov: 30 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}>
        <color attach="background" args={['#0a0d10']} />
        <fog attach="fog" args={['#0a0d10', 18, 34]} />
        <Rig still={reduce} />
        <ambientLight intensity={0.35} />
        <directionalLight position={[3, 7, 5]} intensity={2.6} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004}>
          <orthographicCamera attach="shadow-camera" args={[-6, 6, 4, -4, 0.5, 20]} />
        </directionalLight>
        <directionalLight position={[-5, 2, -3]} intensity={0.35} color="#9fb6c8" />
        <Environment resolution={256} frames={1} environmentIntensity={1.35}>
          <Lightformer form="rect" intensity={2.2} position={[0, 5, 1]} rotation-x={Math.PI / 2} scale={[10, 3, 1]} />
          <Lightformer form="rect" intensity={1.1} position={[-6, 1.5, 2]} rotation-y={Math.PI / 2} scale={[6, 1.2, 1]} color="#cfe0ee" />
          <Lightformer form="rect" intensity={0.8} position={[6, 1, -2]} rotation-y={-Math.PI / 2} scale={[6, 1, 1]} />
          <Lightformer form="ring" intensity={0.6} position={[0, 2, -6]} scale={3} />
        </Environment>

        <group position={[0, -0.6, 0]} rotation={[0, -0.42, 0]}>
          {/* graphite base plate with a chamfered edge */}
          <RoundedBox args={[6.4, 0.14, 2.3]} radius={0.04} smoothness={3} position={[0, 0.05, 0]} receiveShadow>
            <meshPhysicalMaterial color="#1d2227" metalness={0.7} roughness={0.5} clearcoat={0.25} />
          </RoundedBox>
          {/* glass conduit through every stage */}
          <mesh position={[0, 0.55, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.085, 0.085, X1 - X0, 48, 1, true]} />
            <meshPhysicalMaterial color="#cfe3ef" metalness={0} roughness={0.06} transmission={0.92} thickness={0.12} ior={1.45} transparent opacity={0.55} />
          </mesh>
          {STAGES.map(([s, n], i) => <Stage key={s} i={i} letter={s} name={n} heat={heat[s] ?? 0} />)}
          <Pipes feeders={feeders} outs={outs} />
          {/* reject chute under stage B */}
          <mesh position={[SX(1) + 0.08, 0.16, 0.95]} rotation={[0.35, 0, 0]}>
            <boxGeometry args={[0.18, 0.02, 0.7]} />
            <meshStandardMaterial color="#3a2224" metalness={0.6} roughness={0.5} />
          </mesh>
          {!reduce && <Records queue={queue} routes={routes} rejects={rejects} />}
          <ContactShadows position={[0, -0.03, 0]} scale={14} blur={2.4} opacity={0.65} far={3} resolution={512} color="#000000" />
        </group>
      </Canvas>
      <div className="cc-readout" aria-live="off">
        <span>{label ?? 'fleetpulse-processor'}</span>
        <b>{eps.toFixed(0)}</b><small>records/s on this screen</small>
      </div>
    </div>
  )
}
