# FleetPulse

**Real-time fleet disruption intelligence for urban delivery dispatchers — built on Condense.**

> Configure 2026 (Condense × Bosch MPS) · Domain: fleet management, vehicle health, EV charging, loading zones, driver safety.

Urban delivery dispatchers see GPS, vehicle health, road congestion, loading-bay occupancy and EV
charge as separate alerts. FleetPulse correlates these streams **in a Condense pipeline** into one
explainable delivery-risk score per trip, and proposes feasible recovery actions (reassign, reroute,
alternate bay, charging stop) for a human dispatcher to review.

## Status

🚧 Under active construction during the 48-hour build window (28–29 Nov 2026).

## Repository layout (planned)

| Path | What |
|---|---|
| `frontend/` | Dispatcher web app (see disclosure below) |
| `backend/` | FastAPI API, Kafka consumer, projections, WebSocket, AI services |
| `condense/` | Condense custom transform application(s) |
| `generator/` | Seeded synthetic fleet event generator |
| `docs/` | Architecture, event contracts, topic catalogue |

## License

MIT — see [LICENSE](LICENSE).
