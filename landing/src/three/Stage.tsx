import { Canvas } from '@react-three/fiber'
import { Component, Suspense, type ReactNode } from 'react'
import * as THREE from 'three'
import { CityScene } from './CityScene'

/** The city is atmosphere, never a dependency: if WebGL is missing or the scene throws, the page renders without it. */
class SceneGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

const webglOK = () => {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

/** Fixed full-viewport WebGL layer behind every scroll section. Filmic tone mapping, no post effects. */
export function Stage() {
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    <div className="stage" aria-hidden>
      {webglOK() && (
        <SceneGuard>
          <Canvas
            dpr={[1, 2]}
            frameloop={reduce ? 'demand' : 'always'}
            gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.1 }}
            camera={{ position: [38, 54, 96], fov: 38, near: 0.5, far: 600 }}
          >
            <Suspense fallback={null}>
              <CityScene />
            </Suspense>
          </Canvas>
        </SceneGuard>
      )}
    </div>
  )
}
