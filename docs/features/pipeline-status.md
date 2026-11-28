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

## Efficiency (v1.0.3 of the transform, 28 Nov ~22:30 IST)
Measured on the shared cluster before the change: inputs ≈ 11.5 msg/s, but `state.v1` ≈ 32.8 msg/s × ~6 KB
(≈ 200 KB/s), processor lag steady at 400–490 records, stage B/E p95 ≈ 97 ms in a 50m-CPU container.
- **Batch coalescing:** the Kafka runner hands each poll to `Processor.handle_batch`. Stages A–D run per event, and
  stage E runs once per affected trip per batch. Decisions (`action.review`), reschedules and partner replies are
  still answered one by one, in order.
- **Change suppression:** a trip state is emitted only when something material changed (risk, band, ETA minute,
  lateness, reasons, status, choice, option feasibility/rank/lateness, freshness, partner refs, arrival SoC, missing
  inputs) or an alert moved, plus a 30 s heartbeat. The version only advances on emitted states, so the action loop's
  `expected_version` check is unaffected. Counter `suppressed` in `pipeline.metrics` shows how many were skipped.
- **True lag for the app's group:** `app-state-v1` now commits its offsets, so its lag in X-Ray and the Condense UI is real.

Same S1 scenario, offline: 4,757 → **963** trip states (−80 %), 18.9 → **4.1 MB** (−78 %), 0.52 → **0.20 s** CPU.
All 44 tests, including the canonical DL-17 numbers, pass unchanged.

**Live in Condense after the upgrade (v1.0.3, CPU 50m → 250m, 28 Nov ~22:55 IST):** inputs 23.9 msg/s, `state.v1`
7.9 msg/s (0.33 outputs per input, was 2.85), processor lag 0–103 draining to 0 (was a steady 400–490), pulse-city lag
2–4, app-state lag 0–17 (now real). Condense's own observability had shown the processor pinned at its 50m CPU limit.

**Resilience:** the API's simulator loop now skips a failing event instead of dying (logged in `/api/health` →
`sim_errors`), and `/api/health` restarts the loop if it ever stops. This was found when the producer's idle broker
connection timed out and the live feed silently stopped.

**Third-party probes (v1.0.4):** the prebuilt Condense Data Simulator writes its own telematics schema into
`raw.vehicle.v1`; stage B normalises it and enforces the Mumbai geofence, so its records show up in
`rejected_by_reason.OUT_OF_REGION` or as `PROBE-*` vehicles. Tests: `tests/test_probe_adapter.py`.
