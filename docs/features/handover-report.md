# Shift handover report

`GET /api/reports/handover.md` (Apps tab) generates the briefing a dispatcher writes by hand at shift change:
deliveries table, items awaiting approval, late trips with their best option, what automation did by tier,
city hazards, the five biggest explained risk changes, pipeline health (latency SLO, rejects, stale feeds) and
the ledger verification with its head hash. Deterministic Markdown, so it is reproducible and every figure traces
to stored records.
