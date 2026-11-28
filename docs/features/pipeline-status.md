# Pipeline status and `pipeline.metrics`

**Problem.** The header used to say "Kafka · local failover" without saying why, and a judge reads that as "Condense isn't running".

**What it does now.**
- The transform (`condense/fleetpulse-processor`) measures itself and publishes `pipeline.metrics` to `state.v1`
  (key `pipeline`) every 5 s: in/out per stage A–F, p50/p95 ms per stage, rejected counts by reason code
  (including `DUPLICATE`), outputs by topic, `transform_version`, `config_version` and `runtime`
  (`FP_RUNTIME`: `condense` in the workspace, `kafka-runner` elsewhere, `in-process` for the API's failover copy).
  Stages C and D are one pass in the code, so they are timed together and marked `timed_with: "C"`.
- `GET /api/pipeline/live` returns the latest metrics (per runtime), per-topic end offsets and the lag and member
  count of every `outliers_*` consumer group (read-only AdminClient, cached 5 s).
- `GET /api/health` → `pipeline` gives one of three states, shown as the header pill (click → `/xray`):

| State | Condition | Pill |
|---|---|---|
| live | transform output consumed ≤ 10 s ago and transform lag ≤ 1,000 | violet "Condense · live" (only when the transform reports `runtime=condense`; otherwise "Kafka · live") |
| degraded | outputs 10–60 s old, or lag > 1,000 | amber, with the reason |
| failover | nothing for > 60 s | grey "Local failover", with the measured reason, e.g. "processor group has no members" |

**Honesty.** The label never claims Condense unless the transform itself says it runs there. The failover reason is
measured (group members, connection state, output age), not assumed.

Tests: `tests/test_pipeline_metrics.py` (stage counts add up; rejected reasons; 5 s cadence).
