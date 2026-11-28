# Event lineage

**Problem.** Auditors and partners need to see one input travel through the pipeline to a decision.

**How.** Every derived event carries `parent_event_ids` (vehicle, road, bay and charger events that
affected the trip, last 40). `GET /api/runs/{run}/trips/{trip}/lineage` returns those inputs grouped by
topic and stage plus the resulting state and alerts; `GET /api/trace/{trace_id}` follows a single trace ID.

**Limit.** Lineage is bounded to the last 40 parents per trip to keep events small.
