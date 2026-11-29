# Pipeline canvas (`/flow`)

**Problem.** X-Ray shows one transform's stages. Nobody could see the whole system at once: which sources feed which
topics, which Condense transforms read and write what, who consumes the outputs, and where each transform runs right now.
The Condense workspace canvas did not show this either (custom transforms declare topics in code; see the
[pipeline guide](../CONDENSE-PIPELINE-GUIDE.md)).

**How it works.**
- `GET /api/pipeline/topology` assembles the graph from each transform's `topology.json` (inputs, outputs, consumer
  group), the live `pipeline.metrics` of every transform (state, runtime, p95, counters), per-topic record counts, and
  the seven partner consumer groups.
- The page lays it out in six columns (sources, input topics, primary transforms, output topics, downstream transforms,
  consumer groups); feedback edges (downstream transforms writing back to output topics) loop under the graph.
- Edge weight and dash speed follow the measured rate (counts diffed between polls). Each transform shows its runtime
  annunciator: CONDENSE, KAFKA RUNNER, IN-PROCESS (dashed) or SILENT.
- Pan (drag), zoom (wheel, about the cursor), fit, hover to isolate a node's connections, click for an inspector
  (version, p95, consumer group, reads and writes with live rates, counters). **Export PNG** renders the whole graph at
  2x for the submission deck.

**Where in the code.** `backend/app/routers/streamops.py` (`topology`) · `condense/*/topology.json` ·
`landing/src/apps/pages/Flow.tsx`, `streamops.css`.

**Limits.** Rates are what the app observes (projected outputs and recorded inputs), not broker-side throughput.
