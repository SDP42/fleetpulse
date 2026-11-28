// Live 3D vehicle twin: a procedural light commercial van (no downloaded model). The body is an extruded side profile
// with bevelled edges and clear-coat paint; glass, lights, bumpers, alloy wheels and arches are modelled; studio light
// comes from procedural light-formers. X-ray turns the shell into a wireframe so the live components show through,
// each lit by its telemetry state.
import { ContactShadows, Environment, Html, Lightformer, MeshReflectorMaterial, OrbitControls, RoundedBox } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'

export type Part = { id: string; name: string; state: 'ok' | 'watch' | 'alert' | 'none'; reading?: string; pos: [number, number, number]; size: [number, number, number] }
const COL = { ok: '#4fd18b', watch: '#f2a93b', alert: '#f0524f', none: '#5f6870' }
const HALF = 0.91 // half body width

/** Side profile of the van (x: front -2.25 → rear 2.08, y: sill 0.62 → roof 2.38), rounded at every corner. */
function bodyShape() {
  const s = new THREE.Shape()
  s.moveTo(-2.25, 0.72)
  s.lineTo(-2.25, 0.98)
  s.quadraticCurveTo(-2.24, 1.16, -2.08, 1.24) // nose
  s.lineTo(-1.86, 1.32)                        // short bonnet
  s.quadraticCurveTo(-1.76, 1.35, -1.72, 1.42)
  s.lineTo(-1.3, 2.06)                         // windscreen
  s.quadraticCurveTo(-1.24, 2.16, -1.1, 2.17)
  s.lineTo(-0.72, 2.17)                        // cab roof
  s.quadraticCurveTo(-0.62, 2.18, -0.6, 2.28)
  s.quadraticCurveTo(-0.58, 2.38, -0.46, 2.38) // step up to the cargo box
  s.lineTo(1.96, 2.38)
  s.quadraticCurveTo(2.08, 2.38, 2.08, 2.26)
  s.lineTo(2.08, 0.74)
  s.quadraticCurveTo(2.08, 0.62, 1.96, 0.62)
  s.lineTo(-2.13, 0.62)
  s.quadraticCurveTo(-2.25, 0.62, -2.25, 0.72)
  return s
}

function Glow({ p, sel, onPick }: { p: Part; sel: boolean; onPick: (id: string) => void }) {
  const m = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    if (!m.current) return
    const pulse = p.state === 'alert' ? 0.7 + Math.sin(clock.elapsedTime * 5) * 0.35 : p.state === 'watch' ? 0.55 : 0.3
    ;(m.current.material as THREE.MeshStandardMaterial).emissiveIntensity = sel ? 1.4 : pulse
  })
  return (
    <RoundedBox ref={m as any} args={p.size} radius={Math.min(...p.size) * 0.18} smoothness={3} position={p.pos}
      onClick={(e) => { e.stopPropagation(); onPick(p.id) }} onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
      <meshStandardMaterial color={COL[p.state]} emissive={COL[p.state]} roughness={0.4} metalness={0.2} transparent opacity={sel ? 0.98 : 0.85} toneMapped={false} />
      {sel && <Html center distanceFactor={7} position={[0, p.size[1] / 2 + 0.35, 0]}><div className="tw-tag"><b>{p.name}</b>{p.reading && <span>{p.reading}</span>}</div></Html>}
    </RoundedBox>
  )
}

function Wheel({ x, z }: { x: number; z: number }) {
  const side = Math.sign(z)
  return (
    <group position={[x, 0.4, z]}>
      <group rotation={[Math.PI / 2, 0, 0]}>
        <mesh castShadow><cylinderGeometry args={[0.4, 0.4, 0.27, 40]} /><meshStandardMaterial color="#111416" roughness={0.92} /></mesh>
        <mesh position={[0, side * 0.136, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.33, 0.07, 14, 40]} /><meshStandardMaterial color="#16191c" roughness={0.85} /></mesh>
        <mesh position={[0, side * 0.12, 0]}><cylinderGeometry args={[0.25, 0.25, 0.05, 36]} /><meshStandardMaterial color="#b9c0c5" metalness={0.9} roughness={0.22} /></mesh>
        {Array.from({ length: 5 }, (_, i) => (
          <mesh key={i} position={[0, side * 0.15, 0]} rotation={[0, (i / 5) * Math.PI * 2, 0]}>
            <boxGeometry args={[0.05, 0.02, 0.44]} /><meshStandardMaterial color="#d4d9dc" metalness={0.95} roughness={0.18} />
          </mesh>
        ))}
        <mesh position={[0, side * 0.16, 0]}><cylinderGeometry args={[0.06, 0.06, 0.03, 16]} /><meshStandardMaterial color="#2a3036" metalness={0.8} roughness={0.3} /></mesh>
      </group>
      {/* wheel arch flare */}
      <mesh position={[0, 0, side * 0.06]} rotation={[0, 0, 0]}><torusGeometry args={[0.47, 0.045, 10, 40, Math.PI]} /><meshStandardMaterial color="#14171a" roughness={0.8} /></mesh>
    </group>
  )
}

function Van({ parts, sel, onPick, xray }: { parts: Part[]; sel: string | null; onPick: (id: string) => void; xray: boolean }) {
  const geo = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(bodyShape(), { depth: HALF * 2, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 5, curveSegments: 24 })
    g.translate(0, 0, -HALF)
    g.computeVertexNormals()
    return g
  }, [])
  const edges = useMemo(() => new THREE.EdgesGeometry(geo, 28), [geo])
  const windscreen = useMemo(() => { // quad on the windscreen slope, a hair proud of the body
    const a = new THREE.Vector2(-1.71, 1.44), b = new THREE.Vector2(-1.31, 2.04)
    const len = a.distanceTo(b), ang = Math.atan2(b.y - a.y, b.x - a.x)
    return { len, ang, cx: (a.x + b.x) / 2 - 0.05 * Math.sin(ang), cy: (a.y + b.y) / 2 + 0.05 * Math.cos(ang) }
  }, [])
  const sideWin = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-1.62, 1.46); s.lineTo(-1.3, 1.98); s.quadraticCurveTo(-1.26, 2.05, -1.16, 2.05); s.lineTo(-0.76, 2.05); s.lineTo(-0.76, 1.46); s.lineTo(-1.62, 1.46)
    return new THREE.ShapeGeometry(s, 12)
  }, [])
  const glass = <meshPhysicalMaterial color="#0d161d" metalness={0.6} roughness={0.04} clearcoat={1} transparent opacity={xray ? 0.15 : 0.92} />
  return (
    <group>
      {/* body shell: clear-coat fleet white, or a translucent shell + cyan wireframe in x-ray */}
      <mesh geometry={geo} castShadow={!xray} receiveShadow>
        <meshPhysicalMaterial color="#eef0ee" metalness={0.25} roughness={0.32} clearcoat={1} clearcoatRoughness={0.08}
          transparent opacity={xray ? 0.09 : 1} depthWrite={!xray} />
      </mesh>
      {xray && <lineSegments geometry={edges}><lineBasicMaterial color="#4cc9f0" transparent opacity={0.45} /></lineSegments>}
      {!xray && (
        <>
          {/* glass */}
          <mesh position={[windscreen.cx, windscreen.cy, 0]} rotation={[0, 0, windscreen.ang]}><boxGeometry args={[windscreen.len, 0.015, 1.7]} />{glass}</mesh>
          {[1, -1].map((s) => <mesh key={s} geometry={sideWin} position={[0, 0, s * (HALF + 0.065)]} rotation={[0, s > 0 ? 0 : Math.PI, 0]} scale={[s > 0 ? 1 : -1, 1, 1]}>{glass}</mesh>)}
          {/* livery: FleetPulse normal-green band and door seams on both sides of the cargo box */}
          {[1, -1].map((s) => (
            <group key={`l${s}`} position={[0, 0, s * (HALF + 0.066)]}>
              <mesh position={[0.74, 1.02, 0]}><boxGeometry args={[2.5, 0.07, 0.004]} /><meshStandardMaterial color="#2fa86a" roughness={0.5} /></mesh>
              <mesh position={[0.74, 1.12, 0]}><boxGeometry args={[2.5, 0.02, 0.004]} /><meshStandardMaterial color="#1d2328" roughness={0.6} /></mesh>
              <mesh position={[-0.42, 1.5, 0]}><boxGeometry args={[0.012, 1.6, 0.004]} /><meshStandardMaterial color="#9aa1a6" /></mesh>
              <mesh position={[-0.2, 1.6, 0]}><boxGeometry args={[0.16, 0.035, 0.03]} /><meshStandardMaterial color="#2a3036" metalness={0.6} roughness={0.3} /></mesh>
            </group>
          ))}
          {/* rear doors seam + handles */}
          <mesh position={[2.15, 1.5, 0]}><boxGeometry args={[0.004, 1.62, 0.012]} /><meshStandardMaterial color="#9aa1a6" /></mesh>
          {/* bumpers, grille, lights, mirrors */}
          <RoundedBox args={[0.22, 0.3, 1.9]} radius={0.06} position={[-2.3, 0.82, 0]}><meshStandardMaterial color="#1a1e21" roughness={0.75} /></RoundedBox>
          <RoundedBox args={[0.18, 0.24, 1.9]} radius={0.05} position={[2.16, 0.78, 0]}><meshStandardMaterial color="#1a1e21" roughness={0.75} /></RoundedBox>
          <mesh position={[-2.29, 1.08, 0]}><boxGeometry args={[0.02, 0.14, 0.9]} /><meshStandardMaterial color="#0c0f11" metalness={0.5} roughness={0.4} /></mesh>
          {[0.66, -0.66].map((z) => <mesh key={`h${z}`} position={[-2.28, 1.1, z]}><boxGeometry args={[0.03, 0.13, 0.36]} /><meshStandardMaterial color="#f4f6ff" emissive="#eef3ff" emissiveIntensity={1.6} toneMapped={false} /></mesh>)}
          {[0.8, -0.8].map((z) => <mesh key={`t${z}`} position={[2.15, 1.32, z]}><boxGeometry args={[0.03, 0.5, 0.12]} /><meshStandardMaterial color="#5a0b07" emissive="#ff2a1a" emissiveIntensity={1.2} toneMapped={false} /></mesh>)}
          {[1, -1].map((s) => (
            <group key={`m${s}`} position={[-1.5, 1.66, s * (HALF + 0.18)]}>
              <mesh position={[0, 0, -s * 0.08]}><boxGeometry args={[0.05, 0.04, 0.14]} /><meshStandardMaterial color="#1a1e21" /></mesh>
              <RoundedBox args={[0.08, 0.26, 0.15]} radius={0.03}><meshStandardMaterial color="#1a1e21" roughness={0.6} /></RoundedBox>
            </group>
          ))}
        </>
      )}
      {/* chassis and wheels */}
      <mesh position={[0, 0.5, 0]}><boxGeometry args={[3.9, 0.18, 1.4]} /><meshStandardMaterial color="#20262b" roughness={0.8} /></mesh>
      {[[-1.45, HALF + 0.03], [-1.45, -HALF - 0.03], [1.38, HALF + 0.03], [1.38, -HALF - 0.03]].map(([x, z]) => <Wheel key={`${x}${z}`} x={x} z={z} />)}
      {parts.map((p) => <Glow key={p.id} p={p} sel={sel === p.id} onPick={onPick} />)}
    </group>
  )
}

export default function Twin3D({ parts, selected, onPick }: { parts: Part[]; selected: string | null; onPick: (id: string) => void }) {
  const [xray, setXray] = useState(false)
  useEffect(() => { if (selected) setXray(true) }, [selected]) // a picked component is inside the body: show it
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    <div className="tw">
      <Canvas shadows camera={{ position: [6.6, 3.3, 7.0], fov: 34 }} dpr={[1, 2]} onPointerMissed={() => onPick('')}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}>
        <color attach="background" args={['#0a0d10']} />
        <fog attach="fog" args={['#0a0d10', 9, 18]} />
        <ambientLight intensity={0.25} />
        <directionalLight position={[4, 7, 5]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} />
        <directionalLight position={[-5, 3, -4]} intensity={0.5} color="#9fb6c8" />
        <Environment resolution={256} frames={1} environmentIntensity={1.1}>
          <Lightformer form="rect" intensity={2.4} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 4, 1]} />
          <Lightformer form="rect" intensity={1.2} position={[-6, 2, 2]} rotation-y={Math.PI / 2} scale={[8, 1.5, 1]} color="#d8e6f2" />
          <Lightformer form="rect" intensity={0.9} position={[6, 2, -2]} rotation-y={-Math.PI / 2} scale={[8, 1.2, 1]} />
          <Lightformer form="ring" intensity={0.5} position={[0, 2, -7]} scale={4} />
        </Environment>
        <group position={[0.05, 0, 0]}>
          <Van parts={parts} sel={selected} onPick={onPick} xray={xray} />
        </group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} receiveShadow>
          <circleGeometry args={[6, 64]} />
          <MeshReflectorMaterial resolution={512} mixBlur={1} mixStrength={6} blur={[300, 80]} roughness={0.9} depthScale={1.1}
            minDepthThreshold={0.4} maxDepthThreshold={1.3} color="#0f1317" metalness={0.4} mirror={0.4} />
        </mesh>
        <ContactShadows position={[0, 0.002, 0]} scale={9} blur={2.2} opacity={0.7} far={2.5} resolution={512} color="#000000" />
        <OrbitControls target={[0, 1.2, 0]} enablePan={false} minDistance={5} maxDistance={13} maxPolarAngle={Math.PI / 2.08} autoRotate={!selected && !reduce} autoRotateSpeed={0.5} />
      </Canvas>
      <div className="tw-tools">
        <button className={`chip ${xray ? 'live' : ''}`} onClick={() => setXray((x) => !x)} aria-pressed={xray}>{xray ? 'X-ray on' : 'X-ray off'}</button>
        <span className="muted">drag to orbit · click a part</span>
      </div>
    </div>
  )
}
