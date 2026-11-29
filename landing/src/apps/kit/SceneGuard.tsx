import { Component, type ReactNode } from 'react'

/** 3D is never a dependency: if WebGL is missing or a scene throws, render the fallback and keep the page alive. */
export class SceneGuard extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children
  }
}
