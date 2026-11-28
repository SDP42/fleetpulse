# Architecture decision records

Short records of each significant choice: the context, what we decided, what we rejected and the
consequences. Format: [ADR](https://adr.github.io/) (Nygard style).

| # | Decision | Status |
|---|---|---|
| [001](001-python-fastapi-backend.md) | Python + FastAPI for the backend | Accepted |
| [002](002-transport-agnostic-processor.md) | Transport-agnostic stream processor | Accepted |
| [003](003-topic-and-connector-budget.md) | 6 topics, ≤4 connectors | Accepted |
| [004](004-explainable-rule-risk-first.md) | Explainable rule risk first, ML as second opinion | Accepted |
| [005](005-idempotency-and-run-ids.md) | Event-ID idempotency and unique run IDs | Accepted |
| [006](006-risk-tiered-automation.md) | Risk-tiered automation with human-in-the-loop | Accepted |
| [007](007-synthetic-ground-truth.md) | Synthetic data with hidden ground truth | Accepted |
| [008](008-claude-tool-runner-copilot.md) | Claude tool-runner copilot with offline fallback | Accepted |
| [009](009-hybrid-rag.md) | Hybrid RAG; reranker rejected | Accepted |
| [010](010-disclosed-frontend-reuse.md) | Reuse the pre-window frontend, disclosed | Accepted |
| [011](011-mumbai-anchored-synthetic-world.md) | Mumbai-anchored synthetic world | Accepted |
| [012](012-downstream-condense-transforms.md) | Downstream Condense transforms for data quality and tamper evidence | Accepted |
