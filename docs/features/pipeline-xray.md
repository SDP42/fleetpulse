# Pipeline X-Ray (`/xray`)

**Problem.** "Condense does the work" was a claim in the docs; nothing on screen showed what happens to records inside
the transform: how many each stage passes on, where they are rejected or suppressed, how long each stage takes, and
what one specific record turned into. The [pipeline canvas](pipeline-canvas.md) shows the whole system; X-Ray opens
`fleetpulse-processor` itself.

**What it shows.**
- **Header readouts** from the transform's own `pipeline.metrics` ([pipeline-status.md](pipeline-status.md)): records
  in and out per second (with trend), the share of risk results suppressed because nothing material changed,
  duplicates dropped at A, records dead-lettered at B, and p95 per record across A → F. The honest status pill, the
  runtime tag, the transform and config versions, and a link to the Condense UI sit underneath the title.
- **The stage funnel:** the four input topics feed six stage modules A–F inside one housing. A band runs through them
  whose thickness is the number of records each stage passes on (square-root scale), so the growth at D (one input
  updates several trips) and the cut at E (unchanged scores suppressed) are visible at a glance. Each module shows its
  ratio (passes all, ×2.03 records, −76% suppressed), records out and the live rate out, p95 with a latency bar, and
  records in. Hover a module for what the stage does.
- **Where it goes:** output wires are weighted by each topic's share of outputs; output pills show count, rate and
  share. A dashed chute under B leads to `rejected.v1` with the top rejection reasons; a faint tail under E counts
  suppressed results.
- **One dot per real record** from the WebSocket stream, coloured by topic, travelling input → stages → output.
  Rejects drop down the chute. At most ~80 dots are in flight; none are spawned while the tab is hidden.
- **Record tape:** the latest records one per line (arrival time, topic, what it is, vehicle or trip, outcome tag:
  IN, ROUTINE / MONITOR / HIGH / URGENT with the risk R, ALERT, WORKFLOW, DEAD-LETTER). Pause it to read; click a line
  (or a dot) to inspect.
- **Stage latency:** p50 bar and p95 tick per stage on a log scale from 1 µs to 10 ms.
- **Where records go:** output counts per topic and, in Kafka mode, each consumer group with its lag.
- **Inspector:** click a tape line or dot, or open `/xray?event=<id>`, to see the event as received next to the trip
  states that cite it in `parent_event_ids` (`GET /api/runs/{run}/events/{event_id}`). Every `EvidenceChip` in the
  app links here.

**Where in the code.** `landing/src/apps/pages/Xray.tsx`, `xray.css` · `GET /api/pipeline/live`
(`backend/app/pipeline_status.py`) · stage counters and timings in `condense/fleetpulse-processor`.

**Limits.** Dots and the tape show what the app received over its WebSocket. Stage rates are diffs of the transform's
cumulative counters between metrics snapshots. Offsets and lag come from Kafka itself and only appear in Kafka mode;
in local or failover mode the runtime label reads `in-process`. Stage A is not timed, and D is timed together with C.
