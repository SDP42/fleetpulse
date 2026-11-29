# FleetPulse feature plan: Condense depth + instrument-grade UI (29 Nov)

Written after an audit of the code on `main` (5a0d023) and the live Condense workspace screenshot. Ordered by what moves
the judging criteria most (Condense use 30 %, completeness, innovation, presentation). Items marked **[built]** ship on
branch `feat/glass-cockpit-condense`; the rest stay planned.

## 1. Audit: what Condense and Kafka do today

| Area | Today | Gap |
|---|---|---|
| Topics (cap 10) | 9 used: `raw.vehicle/ops/infra/context.v1`, `state.v1`, `alerts.v1`, `rejected.v1`, `workflow.v1`, `ml.v1` | One spare. Fine. |
| Connectors (cap 10) | 3 deployed: `probe-telematics` (Data Simulator), `fleetpulse-processor`, `pulse-city` | 7 unused slots. |
| Condense canvas | Three nodes, **no edges** | Custom transforms subscribe in code, so Condense never learns their topics and cannot draw the graph. The submission image looks like three unrelated boxes. |
| Consumers of transform output | Backend projector + 7 clone consumer groups | Nothing *inside Condense* consumes `rejected.v1`, `alerts.v1` or `workflow.v1`: the stream stops at the first hop. |
| Data quality | Stage B dead-letters with a reason code | No per-source scorecard, no schema-drift detection, nobody watches `rejected.v1`. |
| Trust | Backend hash-chained ledger (`/api/ledger/verify`) | The proof lives in the app, not in the stream. A judge cannot see Condense guaranteeing anything. |
| ML | Scored in the backend projector, published to `ml.v1` | Not in Condense (scikit-learn wheels are not reachable from Condense build servers). |
| UI view of the pipeline | X-Ray (one transform, stages A to F) | No whole-system view of every connector, topic and consumer group, and nothing exportable for the submission. |

## 2. Feature list, in build order

### P0: make Condense visibly do more of the work
1. **[built] Declared topic wiring.** Every transform accepts `INPUT_TOPICS` / `OUTPUT_TOPICS` and publishes a
   `topology.json`, so the topics can be entered in Condense and the canvas draws real edges. Guide for the teammate:
   `docs/CONDENSE-PIPELINE-GUIDE.md`.
2. **[built] `fleetpulse-quality` transform (connector 4).** Consumes `rejected.v1` + the processor's `pipeline.metrics`
   on `state.v1`. Emits a per-source **data-quality scorecard** every 10 s (`quality.scorecard` → `state.v1`) and a
   **schema-drift alert** the first time a source starts failing with a new error code or a new payload shape
   (`quality.drift` → `alerts.v1`). Turns the dead-letter topic from a bin into an instrument.
3. **[built] `fleetpulse-notary` transform (connector 5).** Consumes `alerts.v1` + `workflow.v1`, hashes every record
   (SHA-256 of canonical JSON), and every 20 records or 15 s seals a **Merkle checkpoint** chained to the previous one
   (`ledger.checkpoint` → `state.v1`). The backend independently recomputes each root from its own event log: if any
   alert or partner request were altered or dropped after Condense saw it, verification fails. "Kill-Switch Proof" from
   IDEATION-2, now real.
4. **[guide] Second Data Simulator connector (connector 6)** feeding `raw.vehicle.v1` with a different device profile,
   so stage B's adapter and geofence handle two third-party feeds.
5. **[guide] Prebuilt Filter / Alert utility (connector 7)** on `alerts.v1` for urgent alerts, using the spare 10th topic
   `alerts.urgent.v1`.

### P1: instrument-grade UI for those features
6. **[built] Pipeline Canvas `/flow`.** Live, interactive graph of the whole system: sources → input topics →
   transforms → output topics → consumer groups. Edge thickness and dash speed follow the measured rate; every
   transform shows where it runs (Condense, Kafka runner, in-process); pan and zoom, click any node for its live
   numbers, and **Export PNG** for the submission deck.
7. **[built] Data Quality console `/quality`.** Per-source health gauges, reject-reason stack, drift alerts as a
   timeline, and an **Inject malformed batch** control that proves the path end to end.
8. **[built] Notary chain `/notary`.** Sealed checkpoints as a chain of blocks; verify any block against the event log;
   a **tamper drill** that alters one record in the browser and shows the root no longer matches (WebCrypto, no
   server trust needed).

### P2: planned, not built on this branch
9. ML scoring inside Condense (pure-Python export of the late-delivery model so no wheel is needed).
10. Charge Exchange `/exchange` (order book inside Condense), Agent War Room `/warroom`, Golden-Hour crash response.
11. Dashcam vision + Drive Mode, Battery Passport, Cold-chain guardian (see `left.md`).

## 3. Target Condense canvas (for the submission image)

```
 probe-telematics ─┐                                  ┌─► state.v1 ──────────────┐
 (Data Simulator)  ├─► raw.vehicle.v1 ─┐              │                          ▼
 fleet-sim-2 ──────┘                   ├─► fleetpulse-processor (A–F) ─► alerts.v1 ─► fleetpulse-notary ─► state.v1
                     raw.ops.v1 ───────┤              │        │                 └─► urgent-filter ─► alerts.urgent.v1
                     raw.infra.v1 ─────┤              │        └─► rejected.v1 ─► fleetpulse-quality ─► state.v1 / alerts.v1
                     raw.context.v1 ───┴─► pulse-city ┘─► workflow.v1 ─► fleetpulse-notary
```

Seven connectors, nine topics, every node connected.
