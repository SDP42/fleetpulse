# Data quality transform (`fleetpulse-quality`)

**Problem.** Stage B of the main transform dead-letters malformed records to `rejected.v1`, but nothing watched that
topic. A partner silently changing its payload (schema drift) or a feed starting to send impossible values would only
show up later as worse decisions.

**Who benefits.** The pipeline owner (a health score per source), the dispatcher (knows when an input is untrustworthy),
judges (a second Condense consumer that turns the dead-letter stream into an instrument).

**How it works (a Condense custom transform).**
- Consumes `rejected.v1` and the main transform's `pipeline.metrics` on `state.v1` (for the total input count).
- Per source event type: reject counts by error code, a rolling 5-minute window, and a 0-100 health score
  (100 minus 8 per reject in the window).
- **Schema drift:** the first time a source fails with an error code it never failed with before, or arrives with a set
  of payload keys never seen in a rejection, it emits `quality.drift` on `alerts.v1` (severity *high* for a new error
  code, *monitor* for a new shape). Each source/code pair alerts once, so no alert storms.
- Every 10 s it emits `quality.scorecard` on `state.v1`: inputs seen, rejected total, reject rate, overall health
  (100 minus 10 points per 1 % rejected), per-source rows, recent drift.
- Dead letters never carry payload bodies (stage B sanitises them), so the transform only sees identifiers, codes and
  key names.

**Where in the code.** `condense/fleetpulse-quality/` (engine, Kafka runner, Dockerfile, vendored wheel, `topology.json`)
· `backend/app/stream_ops.py` (in-process hosting until deployed, read model) · `backend/app/routers/streamops.py`
(`GET /api/stream-quality`, `POST /api/stream-quality/inject`) · `landing/src/apps/pages/Quality.tsx` · tests in
`tests/test_stream_ops.py`.

**Try it.** Open `/quality` → **Inject malformed batch**. The generator's malformed samples go through the real path
(raw topic → stage B → `rejected.v1` → quality) and three first-failure drift alerts appear with the offending keys.

**Limits.** Health is per source event type, not per producer instance. Reject *rate* per source needs per-source input
counts, which the main transform does not publish yet; the overall rate uses stage A's total.
