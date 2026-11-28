# fleetpulse-processor (Condense custom transform)

Stages A–F of FleetPulse in one application: consumes `<prefix>raw.vehicle.v1`, `<prefix>raw.ops.v1`,
`<prefix>raw.infra.v1`; produces `<prefix>state.v1`, `<prefix>alerts.v1`, `<prefix>rejected.v1`.

Deploy in Condense: Applications → create from this repo folder → build image → Pipeline → Add Transform →
Custom → set environment variables `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_USERNAME`, `KAFKA_PASSWORD`,
`KAFKA_SECURITY_PROTOCOL`, `KAFKA_SASL_MECHANISM`, `TOPIC_PREFIX`, and `FP_RUNTIME=condense` (secrets as masked ENVs, never in the image).

Every 5 s the transform also publishes a `pipeline.metrics` record to `<prefix>state.v1` (key `pipeline`): in/out counts per
stage A–F, p50/p95 ms per stage (C and D are one pass and are timed together), rejected counts by reason, output counts by
topic, `transform_version`, `config_version` and `runtime`. The app's X-Ray and status pill read these, so the numbers come
from the transform itself. `runtime` is whatever `FP_RUNTIME` says (`condense` in the workspace, `kafka-runner` otherwise).

Run locally against the same cluster (for testing): `python main.py` with the `FP_KAFKA_*` variables set.
