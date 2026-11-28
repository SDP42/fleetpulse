# Ecosystem research → feature roadmap

FleetPulse is a hub between **fleet ↔ shipper ↔ insurer ↔ OEM/dealer ↔ charge-point operator ↔
financier ↔ city**. Every party today does manual work that real-time fleet streams can remove.

## Who the organizers work with

* **Zeliot / Condense** — managed Kafka for mobility (BYOC on AWS/GCP/Azure). Public reference:
  VECV (Volvo Eicher) runs 250k+ connected vehicles on Condense
  ([AIM](https://analyticsindiamag.com/ai-trends/how-vecv-built-a-real-time-data-backbone-for-250000-connected-vehicles)).
  Bosch Ltd holds ~14% of Zeliot ([Autocar Pro](https://www.autocarpro.in/news-national/bosch-buys-14-percent-stake-in-zeliot-connected-services-81472)).
* **Bosch Mobility Platforms & Solutions** — fleet clusters: maintenance & repair, condition & value,
  sustainability, safety, service enablement ([bosch-mobility.com](https://www.bosch-mobility.com/en/mobility-topics/fleet-solutions/)).
  Battery in the Cloud (usage certificate for lessors/insurers), e-fleet charging services (CPOs),
  telematics eCall (insurer FNOL), and in India L.OS / Supply Chain Studio with a **Bay & Yard Manager**
  ([Autocar Pro](https://www.autocarpro.in/news/bosch-launches-digital-supply-chain-management-platform-in-india-126141)).

## Manual work we can remove, by party

| Party | Manual work today | FleetPulse feature |
|---|---|---|
| Shipper / e-commerce | SLA-penalty disputes, WISMO calls, Scope-3 reporting | Evidence Pack, Customer ETA bot, GLEC carbon ledger |
| 3PL / dispatcher | Manual reassignment, delay-cause reconstruction, e-way bill edits | Disruption desk, Counterfactual replay, E-way bill auto-switch |
| Fleet owner | Breakdown chasing, warranty paperwork, service booking | Predictive health, Warranty validator, Dealer slot booker |
| Insurer | FNOL evidence gathering, fraud checks | Auto-FNOL packet |
| OEM / dealer | Misuse-vs-defect investigations, bay capacity | Warranty validator, Dealer slot booker |
| Charge-point operator | Demand forecasting, no-shows | CPO slot negotiator agent |
| Financier / lessor | Battery residual-value audits | Battery lease risk feed |
| City | Congestion & waterlogging response | Monsoon waterlogging router (fleet as crowd-sensor) |

## Ranked feature backlog

1. **SLA Dispute Evidence Pack** (agentic) — timeline + delay attribution (carrier / shipper / force majeure).
2. **Counterfactual Replay** — "what if we had reassigned at 10:05?" re-run of the risk engine.
3. **Auto-FNOL Packet** — impact event → claim JSON with speed trace, severity and consistency checks.
4. **Warranty Claim Validator** — duty cycle + DTC history + RAG over a warranty policy.
5. **Live GLEC Carbon Ledger** — per-consignment emissions (ISO 14083 / GLEC v3).
6. **E-way Bill Auto-Switch** — reassignment emits a Part-B update payload (mock).
7. **Monsoon Waterlogging Router** — geofenced hotspots + fleet-wide slowdowns as flood signal.
8. **CPO Slot Negotiator Agent** — reserve a charger when arrival SoC < reserve.
9. **Battery Lease Risk Feed** — SoH trend, fast-charge ratio, deep discharges.
10. **Dealer Slot Auto-Booker** — off-shift service slot from predicted failure window.
11. **Ops Copilot (SQL agent + RAG)** — natural-language questions over live trip tables.
12. **Bay Congestion Exchange** — re-slot bays from predicted arrivals.
13. **Proactive Customer ETA bot** — multilingual (EN / HI / KN) reschedule offers.
14. **Festival Surge Digital Twin** — Monte-Carlo fleet at 1.5× demand.
15. **Driver Fair-Score** — harsh events normalized by congestion/rain context.

All data in FleetPulse is synthetic; partner APIs (e-way bill, CPO, insurer, dealer) are mocked.
