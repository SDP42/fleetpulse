# Impact Scorecard

**Problem.** Features don't prove impact; outcomes do. Judges and fleet owners ask "what did it change?"

**How it works.** When a dispatcher approves an option (or approves an automated reassignment), the backend compares it
with the do-nothing option ("Continue and wait") from the **same trip version** and writes the outcome into the
hash-chained ledger with the decision: late minutes avoided, whether a late delivery was prevented, extra km. `GET /api/impact`
sums those audited records for the run and adds failed first attempts avoided (from the transform's First-Attempt Guard state).
Money and CO₂ use labelled illustrative factors (₹12 per late minute; per-km CO₂ by powertrain).

**Where.** `backend/app/features/impact.py` · `routers/api.py` (action) · `automation/engine.py` (approvals) ·
`routers/city.py` (`/api/impact`) · `landing/src/apps/ImpactStrip.tsx` (Insights).

**Try it.** Dispatch → approve the recommended option on a late delivery → Insights "Impact this run" updates.

**Tests.** `tests/test_impact.py`. **Limits.** Measured on the simulator, not real deliveries.
