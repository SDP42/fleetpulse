# ADR 012: Downstream Condense transforms for data quality and tamper evidence

**Status:** Accepted (29 Nov 2026)

## Context
The Condense workspace showed three disconnected connectors. Inside Condense, nothing consumed `rejected.v1`,
`alerts.v1` or `workflow.v1`: the stream stopped after the first transform. Judging weights Condense use at 30 %, and the
submission needs a pipeline image. We have 7 unused connector slots and 1 spare topic.

## Decision
Add two small custom transforms that consume the main transform's outputs and publish back into existing topics:
- `fleetpulse-quality`: `rejected.v1` + `state.v1` (metrics) → `quality.scorecard` (state.v1), `quality.drift` (alerts.v1).
- `fleetpulse-notary`: `alerts.v1` + `workflow.v1` → `ledger.checkpoint` (state.v1), a Merkle-sealed hash chain.

Same rules as `pulse-city` (ADR 002): transport-agnostic engines, a Kafka runner, a vendored `confluent_kafka` wheel
(PyPI is unreachable from Condense), runtime reported in `pipeline.metrics`, and in-process hosting in the API until a
deployed copy reports, so local mode needs no Kafka. No new topics; new event types only. Every transform publishes a
`topology.json` and accepts `INPUT_TOPICS` so its topics can be declared in Condense and the canvas draws edges.

## Alternatives considered
- **Prebuilt utilities only** (Split, Filter, Alert): cheap, but they move records without adding knowledge. Kept as an
  optional extra (urgent filter) using the spare topic.
- **ML scoring as a transform:** valuable, but scikit-learn wheels are large and PyPI is unreachable; deferred until the
  model is exported to pure Python.
- **Quality and notary inside the main transform:** fewer connectors, but one box doing everything is harder to reason
  about, scale and show; separate consumer groups also prove fan-out.

## Consequences
- The pipeline graph becomes a real DAG with fan-out and feedback (7 connectors with the second simulator).
- `state.v1` and `alerts.v1` carry three more event types; the projector routes them before the generic paths.
- The notary's proof is only as strong as its key material: there is none; it is a hash chain, not a signature. Anchoring
  the head externally is future work.
