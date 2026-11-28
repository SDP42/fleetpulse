# City at a glance (`/hub`) and the Condense core

**Hub.** The launcher after the 3D landing page.
- **Left:** a live three.js hero. **Right:** every app as a tile with one live number (rolling ticker), a sparkline of
  that number since the page opened, and a line on what you do there.
- **Below the apps:** the sandbox ecosystem (seven fictional partner clones, each with its count of new items) and the
  two experiences (Ecosystem Theatre, Pipeline X-Ray), each with a small animated preview.

**Condense core** (`landing/src/apps/CondenseCore.tsx`, React Three Fiber + bloom). The pipeline drawn as an object:
- **Rings:** six rings for stages A–F. Each ring's brightness is that stage's share of output in the transform's
  latest `pipeline.metrics`, so the numbers come from the transform itself.
- **Particles:** they stream in from the four input-topic colours and out in the output-topic colours. Every particle
  is a real record seen on this screen's WebSocket, at most two new particles per frame; rejected records drop out red.
- **Label:** shows records per second on this screen.
- **Reduced motion:** with `prefers-reduced-motion` there are no particles and the scene renders on demand.

The pipeline status pill under the headline links to X-Ray and states the measured reason when not live.

## ⌘K command palette
Press ⌘K (Ctrl+K), or use "Jump to…" in the header, to reach any app, partner clone, experience, delivery (opens `/ops?trip=…`,
which selects it and flies the camera to it) or van. You can also fire a Scenario Lab trigger (overheat, flood, rain,
charger offline, road closure, harsh braking); triggers go into the raw topics and through Condense like any other input.
