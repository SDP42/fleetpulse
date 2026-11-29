# FleetPulse — write-up (Configure 2026)

## Problem
Urban delivery fleets in Mumbai lose promises they could have kept: vehicle health, GPS, traffic, flooding, loading bays,
EV energy, chargers and driver safety are watched in separate tools, so a dispatcher sees a late delivery only after it is late.
Failed first attempts, ghost chargers, monsoon waterlogging and crashes make it worse, and every party (driver, customer,
insurer, charge-point operator, city) learns late and separately.

## Solution
One Condense stream turns every signal into **one explainable risk per delivery** and **ranked recovery options that pass hard
constraints** — then fans the decision out to everyone who needs it.

- **Condense transforms** (the brain): `fleetpulse-processor` (stages A–F: validate, enrich, correlate, risk, constraints, route),
  `pulse-city` (flood risk from tide+rain+crawling vans, Cargo Shield, heat & duty welfare, **Golden-Hour crash response**),
  `fleetpulse-quality` (data contract and source scoring), `fleetpulse-notary` (tamper-evident ledger).
- **Kafka (9 of 10 topics)**: `raw.vehicle|ops|infra|context` → transforms → `state`, `alerts`, `workflow`, `ml`, `rejected`.
  New capabilities add **event types**, never topics.
- **Persona apps** (React + MapLibre): Command, Dispatch, Driver (voice reports), Customer tracking, Fleet (3D twin), Yard, Energy
  (Charger Truth), Safety (context-fair scores), City (live weather, AQI, news, crash corridor), Insights (BI + Impact Scorecard),
  **Agent War Room**, **Charge Exchange** (EVs bid for ports by need inside the processor, measured against
  first-come-first-served), **Dashcam Vision** (camera-explained brakes are never held against the driver), Pipeline X-Ray, Theatre, and seven partner clones that react through Condense.

## Impact (measured on the simulator)
Every approved decision is compared with "continue and wait" from the same trip version and written to the ledger: late
minutes avoided, late deliveries prevented, ₹ penalties avoided, failed first attempts avoided, extra km and CO₂
(`/api/impact`, Insights "Impact this run"). Golden-hour clock: ambulance ETA and time-to-hospital per incident.

## Architecture
```
generator + live APIs ─▶ raw.vehicle/ops/infra/context ─▶ [Condense] fleetpulse-processor (A–F) ─▶ state / alerts / rejected
   (Open-Meteo, OSRM,                                  ├▶ [Condense] pulse-city ────────────────▶ alerts / workflow (partner.request)
    OSM, GDELT)                                         ├▶ quality · notary                      └▶ ml
                                                         ▼
                        FastAPI projector + WebSocket ─▶ persona apps · clones · War Room · Impact Scorecard
                        (actions, approvals, voice reports flow back as raw.ops events → Condense again)
```
Details: `docs/architecture.md`, `docs/CONDENSE-PIPELINE-GUIDE.md`, `docs/condense-deploy.md`.

## Reproduce
`make demo` (installs, runs 80+ tests and the build, then starts backend :8000 + apps :5173; `FP_MODE=local` needs no Kafka).
`make smoke` checks the live API end to end. With `.env` Kafka credentials and `FP_MODE=kafka`, inputs go to Condense.

## Challenges
Condense build servers can't reach PyPI (we vendor the official wheel); the deployed transform needed the right SCRAM
password to join its consumer group; keeping topics ≤ 10 forced an event-type design; honest failover labelling.

## Limitations (honest)
All fleet data is synthetic (Mumbai-anchored, real roads via OSRM, live weather/AQI/news). Money and CO₂ factors are
illustrative. The crash response models coordination only — real emergencies go to 108/112. War Room agents are transparent
rules with an LLM-optional copilot; a human approves every consequential action.

## Next steps
Redeploy the processor and pulse-city in Condense with these features and deploy quality and notary; driver Drive Mode;
real telematics and dashcam adapters; multi-city.
