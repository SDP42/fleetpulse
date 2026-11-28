# ADR-006 · Risk-tiered automation

**Context.** Some reactions are safe to automate (quarantine bad data); others change who does the work or
have legal/financial effect (reassignment, e-way bill filing, insurance claims).

**Decision.** Four tiers chosen by consequence — autonomous, auto-with-undo, human-required, prohibited —
plus runtime escalation to human review when evidence is provisional, confidence is low or the trip is
urgent. See [features/automation.md](../features/automation.md).

**Alternatives.** Everything manual (slow, alert fatigue); everything automatic (unsafe, against the
sandbox rule of never controlling vehicles).

**Consequences.** Every automation decision is persisted with its tier, escalation reasons and outcome,
giving an audit trail; vehicle control is structurally impossible.
