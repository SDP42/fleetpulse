# Risk-tiered automation

**Principle.** The cost of a mistake decides who acts (ADR-006).

| Tier | Meaning | Automations |
|---|---|---|
| **Autonomous** | Internal, reversible, no money/legal effect — runs immediately | Quarantine malformed events · mark stale feeds · seal evidence pack at case open · remove unhealthy vehicle from backup pool · draft dealer slot · anonymised city flood alert |
| **Auto with undo** | Reversible but reaches outside — runs after an undo window | Customer late notice (60 s) · bay soft-hold (45 s, expires) · charger soft-hold (45 s, expires) |
| **Human required** | Changes who does the work, legal filing or money | Reassign vehicle · e-way bill Part-B filing · insurer FNOL · SLA penalty claim · take vehicle out of service |
| **Prohibited** | Never automated | Any vehicle command, speed instruction or safety setting |

**Runtime escalation.** A rule is raised to *human required* when evidence is provisional/stale, the trip
is urgent or critical, the delay is large (>20 min) or a city alert's confidence is <0.8. Escalation never
lowers a tier.

**How** (`backend/app/automation/`). The projector calls `engine.handle()` for every trip state, alert,
hazard and dead letter. Each decision is stored in `automation_run` with tier, escalation reasons, status
(`executed`, `undo_window`, `pending_approval`, `approved`, `rejected`, `undone`) and a dedupe key so one
case triggers one action. Approving a reassignment injects an `action.review` event through the pipeline.

**API.** `GET /api/automation/policy`, `GET /api/automation/runs`, `POST /api/automation/runs/{id}`
with `{"decision": "approve" | "reject" | "undo"}`.

**Observed on S1.** 4 bad events quarantined, V-03 and EV-07 removed from the backup pool, evidence sealed
at case open, bay/charger holds and customer notice in undo windows, reassignment pending → approved →
DL-17 on time → e-way bill update queued for approval.
