# ADR-002 · Transport-agnostic stream processor

**Context.** The core pipeline must run on Condense (rules §3, §8), but workspace credentials arrive
separately and local development must not depend on a shared broker with no availability guarantee (§7).

**Decision.** `Processor.handle(raw_event) -> [(topic_suffix, key, event)]` is a pure, deterministic
object with no I/O. A Kafka runner (Condense custom transform) and an in-process runner (local mode)
wrap the same class.

**Alternatives.** Writing the logic directly against a Kafka client (couples tests to a broker); putting
logic in the backend (would move the core pipeline outside Condense — explicitly not allowed).

**Consequences.** Unit tests replay exact scenarios in milliseconds; counterfactual replay and ML
feature generation reuse the production code path. The backend never computes risk itself.
