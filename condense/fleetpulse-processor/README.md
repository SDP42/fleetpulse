# fleetpulse-processor (Condense custom transform)

Stages A–F of FleetPulse in one application: consumes `<prefix>raw.vehicle.v1`, `<prefix>raw.ops.v1`,
`<prefix>raw.infra.v1`; produces `<prefix>state.v1`, `<prefix>alerts.v1`, `<prefix>rejected.v1` and `partner.request` fan-out to
`<prefix>workflow.v1`.

Deploy in Condense: Applications → create from this repo folder → build image → Pipeline → Add Transform →
Custom → set environment variables `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_USERNAME`, `KAFKA_PASSWORD`,
`KAFKA_SECURITY_PROTOCOL`, `KAFKA_SASL_MECHANISM`, `TOPIC_PREFIX`, and `FP_RUNTIME=condense` (secrets as masked ENVs, never in the image).

Every 5 s the transform also publishes a `pipeline.metrics` record to `<prefix>state.v1` (key `pipeline`): in/out counts per
stage A–F, p50/p95 ms per stage (C and D are one pass and are timed together), rejected counts by reason, output counts by
topic, `transform_version`, `config_version` and `runtime`. The app's X-Ray and status pill read these, so the numbers come
from the transform itself. `runtime` is whatever `FP_RUNTIME` says (`condense` in the workspace, `kafka-runner` otherwise).

Run locally against the same cluster (for testing): `python main.py` with the `FP_KAFKA_*` variables set.


## Partner fan-out and replies (v2, `fleetpulse_processor/partners.py`)

Stage F decides which party around a delivery must hear about a fresh trip state and emits `partner.request`
(field `party`: `cpo`, `dealer`, `insurer`, `shipper`, `chat`, `city`, `eway`) to `workflow.v1`, deduplicated per
party and subject. Each sandbox clone in the app is its own consumer group and reads only its party.
Replies come back on `raw.ops.v1` as `partner.<party>.<verb>`; stage B validates required fields, stage E applies them:

| Reply | Effect on the decision |
|---|---|
| `partner.cpo.slot_confirmed` | that charging option loses its queue wait, check `CPO_SLOT` ok |
| `partner.cpo.slot_rejected` | that charging option becomes infeasible (`CPO_SLOT`) |
| `partner.dealer.slot_booked` / `mobile_van` | the van fails `AVAILABLE` as a backup |
| `partner.city.closure` | the segment is closed: congestion, `ROAD_CLOSED` reason |
| `partner.chat.safe_drop` | service time drops to 2 min, ETA improves |
| others (claim opened, penalty waived/disputed, Part-B updated, ack, keep) | recorded in `partner_refs` and lineage |

No new topics: only new event types inside existing ones (team budget 9 of 10).
