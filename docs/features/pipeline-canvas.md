# Pipeline canvas (`/flow`)

**Problem.** X-Ray shows one transform's stages. Nobody could see the whole system at once: which sources feed which
topics, which Condense transforms read and write what, who consumes the outputs, and where each transform runs right now.
The Condense workspace canvas did not show this either (custom transforms declare topics in code; see the
[pipeline guide](../CONDENSE-PIPELINE-GUIDE.md)).

**What you see.**
- **Header readouts:** ingest and emitted records per second (with 3-minute sparklines), the share of risk scores the
  processor suppressed because nothing changed, dead-letter records, transforms live (and how many run in Condense),
  and the topic budget.
- **The graph, in five columns:** sources → input topics → Condense transforms → output topics → consumers. Consumers
  are the control-room projector, the seven partner consumer groups (one node with a bar per company), and the two
  downstream transforms (`fleetpulse-quality`, `fleetpulse-notary`). Their writes back to output topics are dashed.
- **Live motion:** moving dots are records. Their count and speed follow each topic's measured rate, and line weight
  follows the same rate. Topic nodes carry their own rate and sparkline.
- **Transform faces:** runtime annunciator (CONDENSE, KAFKA RUNNER, IN-PROCESS dashed, or SILENT), version, three key
  figures per transform. The processor also shows a stage strip A–F scaled by records out, so the drop at
  E (suppression) is visible.
- **Follow a record:** four guided traces (van reading → risk alert → sealed; customer reschedule → partner; malformed
  record → data-quality alert; rain forecast → flood warning). The path lights up hop by hop with a plain-language
  note for each step. Click a step or a node to jump; Esc closes. Deep link: `/flow?trace=risk|partner|quality|flood`.
- **Throughput chart:** ingest vs state output over the last three minutes, plus event lanes for workflow, alerts and
  dead-letter. Hover for exact values.
- **Inspector:** click any node for version, config, consumer group, p95, reads and writes with live rates, counters
  with their own rates, and a link to the transform's own page (X-Ray, Quality, Notary, City).
- **Controls:** pan (drag), zoom (wheel, about the cursor), fit, and **Export PNG**, which renders the whole graph at 2x
  with a title band, ready for the submission deck.

**How it works.**
- `GET /api/pipeline/topology` assembles the graph from each transform's `topology.json` (inputs, outputs, consumer
  group), the live `pipeline.metrics` of every transform (state, runtime, p95, counters), per-topic record counts, and
  the partner consumer groups.
- The ops ticker (`stream_ops.ticker`) samples cumulative per-topic and per-partner counts every 2 s
  (`sample_flow`, last 90 samples). `flow_rates()` returns current rates (mean of the last three steps) and the full
  history under `rates` in the topology response, so the page has rates and charts the moment it opens.
- The layout is computed in screen pixels from the canvas size, so text stays at reading size; when the tallest column
  does not fit, the graph is scaled once and widened to fill both axes. Edge ports are spread along each node's side,
  ordered by the node at the other end, so bundles fan out instead of crossing.

**Where in the code.** `backend/app/stream_ops.py` (`sample_flow`, `flow_rates`) ·
`backend/app/routers/streamops.py` (`topology`) · `condense/*/topology.json` · `landing/src/apps/pages/Flow.tsx`,
`streamops.css` · test: `tests/test_stream_ops.py::test_flow_rates_from_samples`.

**Limits.** Rates are what the app observes (projected outputs and recorded inputs), not broker-side throughput. The
record traces describe the real path and code stages; they animate the route, not one specific record id.
