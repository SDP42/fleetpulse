# Pipeline X-Ray (`/xray`)

**Problem.** "Condense does the work" was a claim in the docs; nothing on screen showed records moving through the
transform, where they were rejected, or who consumed the output.

**What it shows.** A live left-to-right swimlane: sources → the four input topics → the `fleetpulse-processor`
transform with stages A–F → the five output topics → the consumer groups.

- **One dot per real record** from the WebSocket stream, coloured by topic (UI-UX-SPEC §3). Inputs travel from their
  source through the stages; outputs leave stage F for their topic and consumer group; rejects drop to
  `rejected.v1` with a white outline. More than ~90 dots in flight are sampled, and the page says so.
- **Stage panels** show in/out counts and p95 latency from the transform's own `pipeline.metrics`
  ([pipeline-status.md](pipeline-status.md)), not from the backend. C and D are one pass and say so.
- **Topic pills** show real end offsets and **group cards** show members and lag (read-only Kafka admin, 5 s cache).
- **Inspector:** click a dot, or open `/xray?event=<id>`, to see the event as received next to the trip states
  that cite it in `parent_event_ids` (`GET /api/runs/{run}/events/{event_id}`). Every `EvidenceChip` in the app links here.
- The honest status pill and its measured reason sit in the header, plus a link to the Condense UI.

**Limits.** Dots show what the app received over its WebSocket; offsets and lag come from Kafka itself. In
local or failover mode the runtime label reads `in-process`.
