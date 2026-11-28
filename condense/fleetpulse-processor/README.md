# fleetpulse-processor (Condense custom transform)

Stages A–F of FleetPulse in one application: consumes `<prefix>raw.vehicle.v1`, `<prefix>raw.ops.v1`,
`<prefix>raw.infra.v1`; produces `<prefix>state.v1`, `<prefix>alerts.v1`, `<prefix>rejected.v1`.

Deploy in Condense: Applications → create from this repo folder → build image → Pipeline → Add Transform →
Custom → set environment variables `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_USERNAME`, `KAFKA_PASSWORD`,
`KAFKA_SECURITY_PROTOCOL`, `KAFKA_SASL_MECHANISM`, `TOPIC_PREFIX` (secrets as masked ENVs, never in the image).

Run locally against the same cluster (for testing): `python main.py` with the `FP_KAFKA_*` variables set.
