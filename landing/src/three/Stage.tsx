import { Canvas } from '@react-three/fiber'
import { Bloom, ChromaticAberration, EffectComposer, Noise, Vignette } from '@react-three/postprocessing'
import { Suspense } from 'react'
import * as THREE from 'three'
import { CityScene } from './CityScene'

/** Fixed full-viewport WebGL layer that sits behind every scroll section. */
export function Stage() {
  return (
    <div className="stage" aria-hidden>
      <Canvas
        dpr={[1, 1.75]}
        gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
        camera={{ position: [0, 70, 120], fov: 42, near: 0.5, far: 600 }}
      >
        <Suspense fallback={null}>
          <CityScene />
          <EffectComposer multisampling={0}>
            <Bloom intensity={1.15} luminanceThreshold={0.55} luminanceSmoothing={0.2} mipmapBlur />
            <ChromaticAberration offset={new THREE.Vector2(0.0006, 0.0008)} />
            <Noise opacity={0.045} />
            <Vignette eskil={false} offset={0.18} darkness={0.85} />
          </EffectComposer>
        </Suspense>
      </Canvas>
    </div>
  )
}
