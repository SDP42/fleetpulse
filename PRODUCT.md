# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + Vite + TypeScript with MapLibre GL for maps (user-confirmed), one app with a route per persona, sharing the
landing page's project. Backend: Python FastAPI with REST + WebSocket. Stream: Condense-managed Kafka.

## Users

- **Dispatcher** (primary) at a small, EV-heavy last-mile delivery fleet in Mumbai: watches every active delivery,
  decides recovery actions when a promise is at risk.
- **Driver**: on the road in a van; needs the next stop, a route, hazards, handoff orders, and one-tap problem reports
  while stopped.
- **End customer**: waiting for a delivery; wants an honest arrival window and a way to reschedule.
- Back-office roles following the same trips: **fleet/maintenance manager**, **yard/loading-bay coordinator**,
  **EV energy/charging planner**, **safety reviewer**, **city/traffic authority**.

## Product Purpose

FleetPulse fuses GPS, CAN health, EV battery, road congestion, loading-bay occupancy, charger queues, rain and
driving-safety events into one explainable risk per delivery, with ranked recovery options that pass hard
constraints. Success: the dispatcher sees which delivery will miss its promise, why, and what is still feasible,
before it escalates — and every party around the delivery gets the evidence it needs.

## Positioning

The decision is made inside a Condense stream pipeline from fused signals (not separate alerts), explained in points
per factor, closed-loop (decisions return as events), and shared as evidence with partners (shipper, insurer, OEM,
charge-point operator, GST, city, customer).

## Operating Context

Configure 2026 hackathon (Zeliot/Condense × Bosch MPS), 48-hour build, judged on Condense use, mobility impact,
completeness, innovation and presentation. Demo is live; a ≤5-minute video is required. Kafka topics must use the
team prefix `outliers_`; at most 10 connectors and the organiser's topic limit (we budget 6 topics).

## Capabilities and Constraints

- All data synthetic or openly licensed (Open-Meteo, OSRM/OpenStreetMap, OSM chargers). Never control real vehicles.
- Partner systems are working sandbox clones (OCPI, NIC e-way bill, insurer FNOL, dealer, messaging, yard, city).
- Human-in-the-loop for consequential actions; tiered automation for the rest.
- No photographs or raster imagery in the product UI: live maps, data and drawn components only (user request).
- Must be responsive from phone to desktop.

## Brand Commitments

- Name: FleetPulse. Visual world (29 Nov, user request): "glass cockpit", replacing the earlier glowing navy/mint
  look on every surface including the landing page. See DESIGN.md.
- Canonical scenario: delivery DL-17 on EV-07, promised 10:40, recovered by an EV-02 handoff.

## Evidence on Hand

Measured on the simulator (docs/ml/metrics.json, tests/): ETA MAE 12.4 min GPS-only → 4.4 rules → 3.4 ML; late F1
0.88; p95 ingest→projection ≈ 11 ms; ledger tamper detection; 5-way bay race → 1 hold. No real customers,
testimonials or real-world performance claims exist — never fabricate them.

## v2 surfaces (28–29 Nov)

City at a glance (`/hub`, three.js Condense core), Pipeline X-Ray (`/xray`), Ecosystem Theatre (`/theatre`), deck.gl City
Twin with 3D OSM buildings on every control-room map, seven fictional sandbox partner clones (`/c/*`) fed by the
transform's `partner.request` fan-out, ⌘K palette and `?demo=1` recording mode. Partners are fictional brands
modelled on categories; never real names, logos or looks.

## Product Principles

1. One decision, not six alerts: lead with the delivery outcome, evidence on demand.
2. Explain every number: components, reasons and lineage are always one click away.
3. Honest about uncertainty and staleness: unknown is shown as unknown, simulated as simulated.
4. People decide consequential actions; automation handles the reversible rest.
5. One stream, many parties: each persona gets an end-to-end flow from the same live evidence.
