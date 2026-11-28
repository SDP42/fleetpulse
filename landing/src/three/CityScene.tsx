import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { scroll } from '../lib/scroll'
import { makeBuildings, makeRoutes, RISK_ROUTE } from './city'

const MINT = new THREE.Color('#65e8cb')
const AMBER = new THREE.Color('#ffb547')
const TEAL = new THREE.Color('#008c83')

/** Canvas-generated lit-window texture used as the buildings' emissive map. */
function useWindowTexture() {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 128
    const g = c.getContext('2d')!
    g.fillStyle = '#000'
    g.fillRect(0, 0, 64, 128)
    for (let y = 4; y < 128; y += 8) {
      for (let x = 4; x < 64; x += 8) {
        const r = Math.random()
        if (r > 0.62) {
          g.fillStyle = r > 0.93 ? '#9ff7e4' : r > 0.8 ? '#ffd9a0' : '#3d5a73'
          g.fillRect(x, y, 4, 4)
        }
      }
    }
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
}

function Buildings() {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const data = useMemo(() => makeBuildings(), [])
  const tex = useWindowTexture()
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const col = new THREE.Color()
    data.forEach((b, i) => {
      m.compose(new THREE.Vector3(b.x, b.h / 2, b.z), q, new THREE.Vector3(b.w, b.h, b.d))
      ref.current.setMatrixAt(i, m)
      col.setHSL(0.58, 0.35, 0.08 + b.glow * 0.08)
      ref.current.setColorAt(i, col)
    })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
  }, [data])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, data.length]} castShadow={false}>
      <boxGeometry />
      <meshStandardMaterial
        roughness={0.55}
        metalness={0.35}
        emissive={'#ffffff'}
        emissiveMap={tex}
        emissiveIntensity={1.4}
      />
    </instancedMesh>
  )
}

function River() {
  const geo = useMemo(() => {
    const pts: THREE.Vector3[] = []
    for (let i = -24; i <= 24; i++) pts.push(new THREE.Vector3(i * 4.2, 0.02, Math.sin(i * 0.25) * 9 + 6))
    const curve = new THREE.CatmullRomCurve3(pts)
    const shape: THREE.Vector3[] = curve.getPoints(300)
    const positions: number[] = []
    const w = 4.2
    for (let i = 0; i < shape.length - 1; i++) {
      const a = shape[i], b = shape[i + 1]
      const dir = new THREE.Vector3().subVectors(b, a).normalize()
      const n = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(w)
      const a1 = a.clone().add(n), a2 = a.clone().sub(n), b1 = b.clone().add(n), b2 = b.clone().sub(n)
      positions.push(...a1.toArray(), ...a2.toArray(), ...b1.toArray(), ...b1.toArray(), ...a2.toArray(), ...b2.toArray())
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.computeVertexNormals()
    return g
  }, [])
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial color="#06263a" emissive="#0a4a66" emissiveIntensity={0.55} metalness={0.9} roughness={0.15} side={THREE.DoubleSide} />
    </mesh>
  )
}

function Route({ curve, risk }: { curve: THREE.CatmullRomCurve3; risk: boolean }) {
  const mat = useRef<THREE.MeshBasicMaterial>(null!)
  useFrame(({ clock }) => {
    const pulse = 0.75 + Math.sin(clock.elapsedTime * (risk ? 5 : 1.6)) * 0.25
    mat.current.color.copy(risk ? AMBER : MINT).multiplyScalar(1.6 * pulse)
  })
  return (
    <mesh>
      <tubeGeometry args={[curve, 400, risk ? 0.32 : 0.22, 8, false]} />
      <meshBasicMaterial ref={mat} toneMapped={false} transparent opacity={0.95} />
    </mesh>
  )
}

/** A van gliding along its route with a glowing head and pulse ring. */
function Vehicle({ curve, offset, speed, risk }: { curve: THREE.CatmullRomCurve3; offset: number; speed: number; risk: boolean }) {
  const g = useRef<THREE.Group>(null!)
  const ring = useRef<THREE.Mesh>(null!)
  const tmp = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ clock }) => {
    const t = (offset + clock.elapsedTime * speed) % 1
    curve.getPointAt(t, g.current.position)
    curve.getTangentAt(t, tmp)
    g.current.rotation.y = Math.atan2(tmp.x, tmp.z)
    g.current.position.y = 0.55
    const k = (clock.elapsedTime * (risk ? 1.4 : 0.8) + offset) % 1
    ring.current.scale.setScalar(1 + k * (risk ? 9 : 5))
    ;(ring.current.material as THREE.MeshBasicMaterial).opacity = (1 - k) * (risk ? 0.9 : 0.45)
  })
  const c = risk ? AMBER : MINT
  return (
    <group ref={g}>
      <mesh>
        <boxGeometry args={[0.9, 0.7, 1.8]} />
        <meshBasicMaterial color={c.clone().multiplyScalar(2.2)} toneMapped={false} />
      </mesh>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={-0.5}>
        <ringGeometry args={[0.8, 1, 48]} />
        <meshBasicMaterial color={c.clone().multiplyScalar(2)} toneMapped={false} transparent side={THREE.DoubleSide} />
      </mesh>
      <pointLight color={c} intensity={risk ? 18 : 6} distance={12} />
    </group>
  )
}

/** Streaming data particles rising from the city — the "events" flowing into the pipeline. */
function DataRain() {
  const count = 1400
  const ref = useRef<THREE.Points>(null!)
  const [positions, speeds] = useMemo(() => {
    const p = new Float32Array(count * 3)
    const s = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      p[i * 3] = (Math.random() - 0.5) * 180
      p[i * 3 + 1] = Math.random() * 60
      p[i * 3 + 2] = (Math.random() - 0.5) * 180
      s[i] = 0.04 + Math.random() * 0.18
    }
    return [p, s]
  }, [])
  useFrame(() => {
    const a = ref.current.geometry.attributes.position as THREE.BufferAttribute
    const boost = 1 + Math.min(6, Math.abs(scroll.velocity) * 0.25)
    for (let i = 0; i < count; i++) {
      let y = a.getY(i) + speeds[i] * boost
      if (y > 60) y = 0
      a.setY(i, y)
    }
    a.needsUpdate = true
  })
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.18} color={TEAL.clone().multiplyScalar(2.5)} transparent opacity={0.7} toneMapped={false} sizeAttenuation depthWrite={false} />
    </points>
  )
}

/** Camera keyframes along the scroll journey: orbit → swoop → chase → top-down → dive. */
const KEYS: { p: number; pos: [number, number, number]; look: [number, number, number] }[] = [
  { p: 0.0, pos: [0, 70, 120], look: [0, 0, 0] },
  { p: 0.14, pos: [70, 40, 60], look: [0, 2, 0] },
  { p: 0.32, pos: [-30, 14, 40], look: [-10, 2, 0] },
  { p: 0.5, pos: [0, 150, 2], look: [0, 0, 0] },
  { p: 0.7, pos: [-90, 30, -50], look: [0, 6, 0] },
  { p: 0.88, pos: [20, 22, 30], look: [0, 4, 0] },
  { p: 1.0, pos: [0, 5, 7], look: [0, 3, 0] },
]

const ease = (t: number) => t * t * (3 - 2 * t)

function CameraRig() {
  const { camera, pointer } = useThree()
  const pos = useMemo(() => new THREE.Vector3(), [])
  const look = useMemo(() => new THREE.Vector3(), [])
  const curLook = useRef(new THREE.Vector3())
  useFrame((_, dt) => {
    const p = scroll.progress
    let i = 0
    while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++
    const a = KEYS[i], b = KEYS[i + 1]
    const t = ease(Math.min(1, Math.max(0, (p - a.p) / (b.p - a.p))))
    pos.set(...a.pos).lerp(new THREE.Vector3(...b.pos), t)
    look.set(...a.look).lerp(new THREE.Vector3(...b.look), t)
    pos.x += pointer.x * 4
    pos.y += pointer.y * 2
    const k = 1 - Math.pow(0.0015, dt)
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
      <color attach="background" args={['#03080f']} />
      <fog attach="fog" args={['#03080f', 60, 230]} />
      <ambientLight intensity={0.25} />
      <hemisphereLight args={['#2a6f8f', '#02060b', 0.6]} />
      <directionalLight position={[60, 80, 30]} intensity={0.6} color="#9fd8ff" />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01}>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color="#050c14" roughness={0.9} />
      </mesh>
      <gridHelper args={[400, 160, '#0f3b46', '#0a2029']} position-y={0.01} />
      <River />
      <Buildings />
      {routes.map((c, i) => (
        <Route key={i} curve={c} risk={i === RISK_ROUTE} />
      ))}
      {routes.map((c, i) => (
        <Vehicle key={'v' + i} curve={c} offset={i * 0.21} speed={i === RISK_ROUTE ? 0.018 : 0.03 + i * 0.004} risk={i === RISK_ROUTE} />
      ))}
      {routes.map((c, i) => (
        <Vehicle key={'w' + i} curve={c} offset={0.5 + i * 0.13} speed={0.025} risk={false} />
      ))}
      <DataRain />
      <CameraRig />
    </>
  )
}
