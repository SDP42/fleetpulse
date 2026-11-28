# Landing page

Vite + React + TypeScript; three.js via react-three-fiber; postprocessing (bloom, chromatic aberration,
noise, vignette); framer-motion; Lenis smooth scrolling.

- **3D city**: seeded procedural layout (instanced buildings with a canvas-generated lit-window texture,
  river ribbon, grid), five delivery routes as glowing tubes, vans with pulse rings, rising data particles
  that speed up with scroll velocity. The at-risk route pulses amber.
- **Camera rig**: seven keyframes mapped to scroll progress (orbit → swoop → street chase → top-down →
  sweep → dive) with mouse parallax and frame-rate-independent damping.
- **Story sections**: kinetic hero + live event ticker; six signals fusing into one decision; pinned
  horizontal pipeline; interactive risk lab using the real formula; scroll-scrubbed DL-17 case; ecosystem
  orbit; stats; portal transition into `/app/`.
- **Accessibility**: readability scrim, reduced-motion support, keyboard-reachable controls.
