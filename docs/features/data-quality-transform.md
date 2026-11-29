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

**The console (`/quality`).**
- **Instrument strip:** overall health gauge, inputs checked, dead-lettered, reject rate, sources clean (no rejects in
  the last 5 minutes), drift alerts this run, and the transform's own p95.
- **Health over time:** one point per scorecard (every 10 s, about 20 minutes kept), amber bars for new rejects and
  dashed markers where drift alerts fired. Hover for the exact values.
- **Sources × error codes:** every input event type the pipeline has seen, clean ones included, with records checked,
  health, and a heat cell per error code (missing, type, range, capacity, enum, time, version, region). Sources with
  recent drift are marked. Click a row to open its contract.
- **Prove the path:** **Inject malformed batch** sends four broken records through the real raw topics
  (`soc_pct = 140`, `lat = 123`, a zone over capacity, `schema_version 9.0`). Each row shows the error code stage B
  should raise and ticks once the scorecard has counted it; when all four tick, the page says nothing malformed
  reached a trip.
- **Drift alerts / Data contract tabs:** the drift timeline (with an explanation of the three drift kinds when there
  are none), and the exact contract stage B enforces for any event type: envelope fields, per-field ranges and
  whether they are required, and the extra rules (capacity, enums, service area). The contract comes from
  `fleetpulse_processor.validate.RULES`, so the page cannot drift from the code.

**API.** `GET /api/stream-quality` returns the scorecard and drifts plus `sources` (every input type with records
checked, from the projector's per-type input counter, merged with the scorecard rows), `codes` (rejects per error code),
`history` (scorecard series), `contract` and `inject_preview`.

**Limits.** Health is per source event type, not per producer instance. Records checked per source are counted where
the app records inputs; in Kafka mode that is what the app produced, not what Condense consumed.
