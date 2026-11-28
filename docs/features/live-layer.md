# Live control-room layer

`frontend/live/` adds live behavior to every workspace without touching the reused screens.

- **Data**: REST snapshot, then WebSocket changes after a cursor; gap → re-snapshot; reconnect with
  exponential backoff + jitter; repaint throttled to 2/s so buttons stay clickable.
- **Honesty**: disconnected → last values kept, decisions disabled; quiet stream → stale banner.
- **Dock** (LIVE / Shift+L): run, mode, in/dupe/rejected/out counters, sim controls (pause, disruption,
  baseline, inject bad events, speed), risk board, raw-topic feed, trip detail with reason codes, six
  component bars, ML second opinion, ranked options with failed checks, ecosystem packet buttons.
- **Copilot** ("Ask FleetPulse") and **packet modals** (`copilot.js`).
