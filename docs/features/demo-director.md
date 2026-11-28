# Judge demo & live pipeline view

**▶ Judge demo** (`POST /api/ops/demo/start`). Resets the scenario and plays an 11-beat narrated story:
dispatcher context → road slowdown → bay fills (with the live "why it changed" sentence) → energy and health
→ automation tiers → city flood sensing → human approval → decision flows back → what-if → trust (ledger + latency)
→ ecosystem. Every number is read live from the running system; the approvals are real API calls by `judge-demo`.
The overlay steers the UI (dock, automation tabs, what-if modal) and highlights the element being discussed.

**⟿ Live pipeline.** An SVG topology (sources → Kafka topics → Condense stages A–F → output topics →
control room, automation, partners, ledger). Each real WebSocket message animates as a packet; counters show
events in/out, rejections and events per second.
