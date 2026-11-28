# ADR-004 · Explainable rule risk first, ML as a second opinion

**Context.** Dispatchers must trust and act on a ranking; the concept defines
`R = 100 × (0.35D + 0.20H + 0.15E + 0.10C + 0.10L + 0.10S)` as an ordinal review priority, not a probability.

**Decision.** The rule score drives alerts, candidates and automation. Learned models (ETA correction,
P(late)) are shown beside it, labeled as a second opinion, and never override hard constraints.

**Alternatives.** Replacing rules with a learned score (better fit on the simulator, but opaque and only
as good as synthetic labels).

**Consequences.** Every decision is explainable by six visible components and reason codes; ML adds
measurable accuracy (ETA MAE 4.36 → 3.42 min on held-out scenarios) without hiding why.
