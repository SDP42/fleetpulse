# ADR-005 · Event-ID idempotency and unique run IDs

**Context.** Kafka delivers at least once; consumers restart; replays must not duplicate alerts (concept §8).

**Decision.** The processor dedupes on `(run_id, event_id)` for 10 minutes; the event log has a unique
`(run_id, event_id)` constraint; projections only accept higher versions; every simulator reset gets a
new run ID; dispatcher commands carry a `request_id` and `expected_version`.

**Why it mattered.** During the build a reused run ID let an older persisted run's higher versions block
fresh state — a real bug that unique run IDs fixed.

**Consequences.** Duplicate events are counted but have no effect; stale commands get HTTP 409 and the
pipeline itself refuses stale versions too.
