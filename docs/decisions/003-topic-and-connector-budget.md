# ADR-003 · Six topics, at most four connectors

**Context.** Rules §7: all resources use the team prefix; usage limits are published by organizers; more
than 10 deployed connectors may disqualify a team (§16).

**Decision.** Three raw inputs (`raw.vehicle`, `raw.ops`, `raw.infra`) and three outputs (`state`,
`alerts`, `rejected`); event type distinguishes payloads within a topic. One custom transform carries all
logical stages A–F; optional prebuilt Alerts/Split utilities bring the total to ≤4.

**Alternatives.** Nine topics with separate normalized/features streams (cleaner, but spends quota);
one connector per stage (exceeds intent of the cap and adds latency).

**Consequences.** Headroom under every quota; intermediate stages stay inside the transform, so lineage
is carried in `parent_event_ids` rather than in extra topics.
