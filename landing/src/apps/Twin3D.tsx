// Live 3D vehicle twin: a procedural van (no images, no downloaded model) whose components glow with live state.
import { Html, OrbitControls, RoundedBox } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import type { Mesh } from 'three'

export type Part = { id: string; name: string; state: 'ok' | 'watch' | 'alert' | 'none'; reading?: string; pos: [number, number, number]; size: [number, number, number] }
const COL = { ok: '#3ee6c1', watch: '#ffb020', alert: '#ff5468', none: '#5c6b78' }

function Glow({ p, sel, onPick }: { p: Part; sel: boolean; onPick: (id: string) => void }) {
  const m = useRef<Mesh>(null)
  useFrame(({ clock }) => {
    if (!m.current) return
    const pulse = p.state === 'alert' ? 0.55 + Math.sin(clock.elapsedTime * 5) * 0.35 : p.state === 'watch' ? 0.45 : 0.22
    ;(m.current.material as any).emissiveIntensity = sel ? 1.1 : pulse
  })
  return (
    <mesh ref={m} position={p.pos} onClick={(e) => { e.stopPropagation(); onPick(p.id) }} onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
      <boxGeometry args={p.size} />
      <meshStandardMaterial color={COL[p.state]} emissive={COL[p.state]} transparent opacity={sel ? 0.95 : 0.78} />
      {sel && <Html center distanceFactor={7} position={[0, p.size[1] / 2 + 0.35, 0]}><div className="tw-tag"><b>{p.name}</b>{p.reading && <span>{p.reading}</span>}</div></Html>}
    </mesh>
  )
}

function Wheel({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0.36, z]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh><cylinderGeometry args={[0.36, 0.36, 0.26, 28]} /><meshStandardMaterial color="#0d141b" roughness={0.9} /></mesh>
      <mesh><cylinderGeometry args={[0.2, 0.2, 0.28, 20]} /><meshStandardMaterial color="#8a9aa8" metalness={0.6} roughness={0.35} /></mesh>
    </group>
  )
}

function Van({ parts, sel, onPick, xray }: { parts: Part[]; sel: string | null; onPick: (id: string) => void; xray: boolean }) {
  const shell = { color: '#c9d6dc', transparent: true, opacity: xray ? 0.14 : 0.92, roughness: 0.45, metalness: 0.15 }
  return (
    <group position={[0, 0, 0]}>
      {/* chassis */}
      <mesh position={[0, 0.55, 0]}><boxGeometry args={[4.3, 0.16, 1.5]} /><meshStandardMaterial color="#3a4a57" /></mesh>
      {/* cab */}
      <RoundedBox args={[1.35, 1.35, 1.76]} radius={0.12} position={[-1.55, 1.3, 0]}><meshStandardMaterial {...shell} /></RoundedBox>
      <mesh position={[-2.23, 1.55, 0]}><boxGeometry args={[0.02, 0.6, 1.5]} /><meshStandardMaterial color="#1e3a48" transparent opacity={xray ? 0.2 : 0.95} /></mesh>
      {/* cargo box */}
      <RoundedBox args={[2.75, 1.75, 1.84]} radius={0.06} position={[0.68, 1.5, 0]}><meshStandardMaterial {...shell} color="#dde6ea" /></RoundedBox>
      <mesh position={[0.68, 1.06, 0.93]}><boxGeometry args={[2.6, 0.08, 0.01]} /><meshStandardMaterial color="#3ee6c1" emissive="#3ee6c1" emissiveIntensity={0.4} /></mesh>
      {[[-1.45, 0.8], [-1.45, -0.8], [1.45, 0.8], [1.45, -0.8]].map(([x, z]) => <Wheel key={`${x}${z}`} x={x} z={z} />)}
      {parts.map((p) => <Glow key={p.id} p={p} sel={sel === p.id} onPick={onPick} />)}
    </group>
  )
}

export default function Twin3D({ parts, selected, onPick }: { parts: Part[]; selected: string | null; onPick: (id: string) => void }) {
  const [xray, setXray] = useState(true)
  return (
    <div className="tw">
      <Canvas camera={{ position: [4.6, 3.1, 5.2], fov: 38 }} dpr={[1, 2]} onPointerMissed={() => onPick('')}>
        <color attach="background" args={['#0b1118']} />
        <ambientLight intensity={0.55} />
        <directionalLight position={[5, 8, 4]} intensity={1.3} />
        <directionalLight position={[-6, 3, -4]} intensity={0.35} color="#6cb6ff" />
        <Van parts={parts} sel={selected} onPick={onPick} xray={xray} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}><circleGeometry args={[4.2, 64]} /><meshStandardMaterial color="#111a24" /></mesh>
        <gridHelper args={[8.4, 21, '#1e2a37', '#16212d']} position={[0, 0.005, 0]} />
        <OrbitControls enablePan={false} minDistance={4.5} maxDistance={11} maxPolarAngle={Math.PI / 2.1} autoRotate={!selected} autoRotateSpeed={0.6} />
      </Canvas>
      <div className="tw-tools">
        <button className={`chip ${xray ? 'live' : ''}`} onClick={() => setXray((x) => !x)}>{xray ? 'X-ray on' : 'X-ray off'}</button>
        <span className="muted">drag to orbit · click a part</span>
      </div>
    </div>
  )
}
