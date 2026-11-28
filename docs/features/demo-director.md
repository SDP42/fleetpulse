# Live demo & simulation

**▶ Live demo** (`POST /api/ops/demo/start`). Resets the scenario and plays an 11-beat narrated live
simulation: dispatcher context → road slowdown → bay fills (with the live "why it changed" sentence) → energy
and health → automation tiers → city flood sensing → human approval → decision flows back → what-if → trust
(ledger + latency) → ecosystem. Every number is read live from the running system; approvals are real API calls
made by the `live-demo` actor. The overlay steers the UI (dock, automation tabs, what-if modal) and highlights the
element being discussed. Stop at any time.

**⟿ Live pipeline.** An SVG topology (sources → Kafka topics → Condense stages A–F → output topics →
control room, automation, partners, ledger). Each real WebSocket message animates as a packet; counters show
events in/out, rejections and events per second.

Beyond the scripted demo, the **Scenario Lab** lets anyone inject their own disruptions into the same live run.
