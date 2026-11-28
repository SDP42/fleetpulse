// The landing city, physically lit: concrete and glass towers with lit floors, asphalt streets with sodium lamps,
// a reflective creek, white delivery vans with head- and tail-lights following their routes. No bloom, no particles,
// no neon: colour appears only where it means something (green routes on time, the amber route at risk).
import { Environment, Lightformer } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { scroll } from '../lib/scroll'
import { BLOCK, GRID, makeBuildings, makeRoutes, mulberry32, RISK_ROUTE } from './city'

const NORMAL = new THREE.Color('#4fd18b')
const CAUTION = new THREE.Color('#f2a93b')

/** Facade texture: floor bands with a mix of warm, cool and dark windows (seeded, so every load is the same city). */
function useFacade() {
  return useMemo(() => {
    const rnd = mulberry32(42)
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = '#000'
    g.fillRect(0, 0, 128, 256)
    for (let y = 6; y < 256; y += 10) {
      const floorLit = rnd() > 0.35
      for (let x = 4; x < 128; x += 9) {
        const r = rnd()
        if (floorLit && r > 0.42) {
          g.fillStyle = r > 0.9 ? '#d7e6f5' : r > 0.62 ? '#ffd39a' : '#5d6a76'
          g.globalAlpha = 0.55 + rnd() * 0.45
          g.fillRect(x, y, 6, 5)
        }
      }
    }
    g.globalAlpha = 1
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [])
}

function Buildings() {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const data = useMemo(() => makeBuildings(), [])
  const tex = useFacade()
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const col = new THREE.Color()
    data.forEach((b, i) => {
      m.compose(new THREE.Vector3(b.x, b.h / 2, b.z), q, new THREE.Vector3(b.w, b.h, b.d))
      ref.current.setMatrixAt(i, m)
      // concrete to dark glass: neutral greys with a faint cool or warm cast
      col.setHSL(b.glow > 0.5 ? 0.58 : 0.08, 0.06, 0.1 + b.glow * 0.07)
      ref.current.setColorAt(i, col)
    })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
  }, [data])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, data.length]}>
      <boxGeometry />
      <meshStandardMaterial roughness={0.42} metalness={0.55} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.85} envMapIntensity={0.9} />
    </instancedMesh>
  )
}

/** Asphalt street strips on the grid lines, with sodium lamps along them. */
function Streets() {
  const strips = useRef<THREE.InstancedMesh>(null!)
  const lamps = useRef<THREE.InstancedMesh>(null!)
  const n = GRID * 2 + 1
  const lines = useMemo(() => {
    const out: { x: number; z: number; w: number; d: number }[] = []
    for (let i = -GRID; i <= GRID; i++) if (i % 3 === 0) {
      out.push({ x: i * BLOCK, z: 0, w: 2.2, d: n * BLOCK })
      out.push({ x: 0, z: i * BLOCK, w: n * BLOCK, d: 2.2 })
    }
    return out
  }, [n])
  const lampPts = useMemo(() => {
    const out: [number, number][] = []
    for (let i = -GRID; i <= GRID; i += 3) for (let j = -GRID; j <= GRID; j += 1) {
      out.push([i * BLOCK + 1.4, j * BLOCK])
      out.push([j * BLOCK, i * BLOCK - 1.4])
    }
    return out
  }, [])
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))
    lines.forEach((l, i) => { m.compose(new THREE.Vector3(l.x, 0.012, l.z), q, new THREE.Vector3(l.w, l.d, 1)); strips.current.setMatrixAt(i, m) })
    strips.current.instanceMatrix.needsUpdate = true
    const one = new THREE.Quaternion()
    lampPts.forEach(([x, z], i) => { m.compose(new THREE.Vector3(x, 1.6, z), one, new THREE.Vector3(1, 1, 1)); lamps.current.setMatrixAt(i, m) })
    lamps.current.instanceMatrix.needsUpdate = true
  }, [lines, lampPts])
  return (
    <>
      <instancedMesh ref={strips} args={[undefined, undefined, lines.length]}>
        <planeGeometry />
        <meshStandardMaterial color="#16191c" roughness={0.88} metalness={0.05} />
      </instancedMesh>
      <instancedMesh ref={lamps} args={[undefined, undefined, lampPts.length]}>
        <sphereGeometry args={[0.13, 8, 6]} />
        <meshStandardMaterial color="#2a2118" emissive="#ffb35c" emissiveIntensity={2.4} />
      </instancedMesh>
    </>
  )
}

function Creek() {
  const geo = useMemo(() => {
    const pts: THREE.Vector3[] = []
    for (let i = -24; i <= 24; i++) pts.push(new THREE.Vector3(i * 4.2, 0.02, Math.sin(i * 0.25) * 9 + 6))
    const shape = new THREE.CatmullRomCurve3(pts).getPoints(300)
    const positions: number[] = []
    const w = 4.2
    for (let i = 0; i < shape.length - 1; i++) {
      const a = shape[i], b = shape[i + 1]
      const dir = new THREE.Vector3().subVectors(b, a).normalize()
      const nrm = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(w)
      const a1 = a.clone().add(nrm), a2 = a.clone().sub(nrm), b1 = b.clone().add(nrm), b2 = b.clone().sub(nrm)
      positions.push(...a1.toArray(), ...a2.toArray(), ...b1.toArray(), ...b1.toArray(), ...a2.toArray(), ...b2.toArray())
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.computeVertexNormals()
    return g
  }, [])
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial color="#05090c" metalness={0.95} roughness={0.12} envMapIntensity={1.4} side={THREE.DoubleSide} />
    </mesh>
  )
}

/** A route as a thin painted ribbon on the street: role colour, no pulse. */
function Route({ curve, risk }: { curve: THREE.CatmullRomCurve3; risk: boolean }) {
  const c = risk ? CAUTION : NORMAL
  return (
    <mesh>
      <tubeGeometry args={[curve, 500, risk ? 0.2 : 0.12, 6, false]} />
      <meshStandardMaterial color={c} emissive={c} emissiveIntensity={risk ? 0.9 : 0.45} roughness={0.6} />
    </mesh>
  )
}

/** A white delivery van with head- and tail-lights, following its route. */
function Van({ curve, offset, speed }: { curve: THREE.CatmullRomCurve3; offset: number; speed: number }) {
  const g = useRef<THREE.Group>(null!)
  const tmp = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ clock }) => {
    const t = (offset + clock.elapsedTime * speed) % 1
    curve.getPointAt(t, g.current.position)
    curve.getTangentAt(t, tmp)
    g.current.rotation.y = Math.atan2(tmp.x, tmp.z)
    g.current.position.y = 0.42
  })
  return (
    <group ref={g}>
      <mesh position={[0, 0.1, -0.15]}><boxGeometry args={[0.78, 0.72, 1.4]} /><meshStandardMaterial color="#d9dcde" roughness={0.35} metalness={0.3} /></mesh>
      <mesh position={[0, -0.02, 0.68]}><boxGeometry args={[0.76, 0.48, 0.42]} /><meshStandardMaterial color="#cfd3d6" roughness={0.3} metalness={0.3} /></mesh>
      <mesh position={[0, 0.12, 0.6]}><boxGeometry args={[0.7, 0.22, 0.3]} /><meshStandardMaterial color="#0d1114" roughness={0.1} metalness={0.8} /></mesh>
      {[-0.27, 0.27].map((x) => <mesh key={`h${x}`} position={[x, -0.08, 0.9]}><boxGeometry args={[0.14, 0.06, 0.02]} /><meshStandardMaterial color="#fff" emissive="#f4f6ff" emissiveIntensity={3} /></mesh>)}
      {[-0.31, 0.31].map((x) => <mesh key={`t${x}`} position={[x, 0, -0.86]}><boxGeometry args={[0.1, 0.12, 0.02]} /><meshStandardMaterial color="#300" emissive="#ff2a1a" emissiveIntensity={2.2} /></mesh>)}
    </group>
  )
}

/** Camera keyframes along the scroll journey: overview, swoop, street level, plan view, orbit, dive. */
const KEYS: { p: number; pos: [number, number, number]; look: [number, number, number] }[] = [
  { p: 0.0, pos: [38, 54, 96], look: [-6, 4, 0] },
  { p: 0.14, pos: [70, 34, 56], look: [0, 4, 0] },
  { p: 0.32, pos: [-30, 12, 40], look: [-10, 4, 0] },
  { p: 0.5, pos: [0, 140, 4], look: [0, 0, 0] },
  { p: 0.7, pos: [-86, 28, -50], look: [0, 6, 0] },
  { p: 0.88, pos: [22, 20, 30], look: [0, 5, 0] },
  { p: 1.0, pos: [4, 6, 9], look: [0, 4, 0] },
]
const ease = (t: number) => t * t * (3 - 2 * t)

function CameraRig() {
  const { camera, pointer } = useThree()
  const pos = useMemo(() => new THREE.Vector3(), [])
  const look = useMemo(() => new THREE.Vector3(), [])
  const nb = useMemo(() => new THREE.Vector3(), [])
  const curLook = useRef(new THREE.Vector3(-6, 4, 0))
  useFrame((_, dt) => {
    const p = scroll.progress
    let i = 0
    while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++
    const a = KEYS[i], b = KEYS[i + 1]
    const t = ease(Math.min(1, Math.max(0, (p - a.p) / (b.p - a.p))))
    pos.set(...a.pos).lerp(nb.set(...b.pos), t)
    look.set(...a.look).lerp(nb.set(...b.look), t)
    pos.x += pointer.x * 2.5
    pos.y += pointer.y * 1.2
    const k = 1 - Math.pow(0.002, dt)
    camera.position.lerp(pos, k)
    curLook.current.lerp(look, k)
    camera.lookAt(curLook.current)
  })
  return null
}

export function CityScene() {
  const routes = useMemo(() => makeRoutes(), [])
  return (
    <>
      <color attach="background" args={['#07090b']} />
      <fog attach="fog" args={['#07090b', 70, 240]} />
      <hemisphereLight args={['#8aa2b8', '#0a0806', 0.35]} />
      <directionalLight position={[-60, 90, 40]} intensity={0.55} color="#b8cbe0" />
      <directionalLight position={[80, 30, -60]} intensity={0.18} color="#ffb35c" />
      <Environment resolution={128} frames={1} environmentIntensity={0.35}>
        <Lightformer form="rect" intensity={1.2} position={[0, 30, -60]} scale={[160, 30, 1]} color="#b7c7d6" />
        <Lightformer form="rect" intensity={0.8} position={[0, 4, 80]} rotation-y={Math.PI} scale={[160, 8, 1]} color="#ffb35c" />
      </Environment>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01}>
        <planeGeometry args={[420, 420]} />
        <meshStandardMaterial color="#0c0e10" roughness={0.95} />
      </mesh>
      <Streets />
      <Creek />
      <Buildings />
      {routes.map((c, i) => <Route key={i} curve={c} risk={i === RISK_ROUTE} />)}
      {routes.map((c, i) => <Van key={`v${i}`} curve={c} offset={i * 0.21} speed={i === RISK_ROUTE ? 0.012 : 0.02 + i * 0.003} />)}
      {routes.map((c, i) => <Van key={`w${i}`} curve={c} offset={0.5 + i * 0.13} speed={0.017} />)}
      <CameraRig />
    </>
  )
}
