# Charger Truth Layer

**Problem.** A charge-point status feed says "online" while the port actually fails to start sessions, or delivers a
fraction of its rated power. A dispatcher who trusts the feed sends a low-battery van to a charger that won't charge it.

**Who benefits.** Dispatchers and the charging planner (honest charging options), drivers (no wasted detours), the
charge-point operator (an uptime SLA measured by its customer's sessions).

**How it works (inside the Condense transform, stage D).**
- Every real session outcome is a `charger.observed` event on `raw.infra.v1` (no new topic): `station_id`,
  `vehicle_id`, `outcome` (`session_started` | `failed`), `kw_rated`, `kw_delivered`, `wait_min`, `failed_reason`.
- `ChargerTruth` keeps a rolling 24 h record per station and derives:
  - `reliability_score` 0–100 = successful sessions weighted by delivered/rated power;
  - `ghost` = the last 3 sessions all failed while the station still reports online;
  - `derated` = median delivered/rated < 60 % over the last 3 successful sessions.
- Stage E: ghost stations are never offered (`CHARGER_TRUSTED` check fails with the evidence); derated stations are
  planned at the power they really deliver, so the charging option honestly costs more minutes.
- A trust flip is published as `charger.truth` on `state.v1` with lineage to the observation that caused it; the
  projector keeps a `charger` projection, writes the audit ledger and pushes it live.

**Where in the code.** `condense/fleetpulse-processor/fleetpulse_processor/truth.py` (model) · `engine.py`
(`charger.observed` handling, `_charge_option`, candidate checks) · `contracts.py` / `validate.py` (event contract) ·
`generator/.../scenario.py` (`_charging_sessions`: healthy background sessions) · `backend/app/features/lab.py`
(`charger_dead`, `charger_slow`) · `backend/app/routers/ops.py` (`GET /api/ops/chargers/truth`) ·
`landing/src/apps/ChargerTrust.tsx` (Energy + VoltGrid "Uptime SLA").

**Try it.** Energy → "Chargers you can trust" → **Kill** on Station B. Within 3 observations it turns *Ghost charger*,
and DL-17's "Charge at Station B" option becomes infeasible while Station A stays available (Dispatch → options). **Derate**
plans the station at ~40 % power instead.

**Tests.** `tests/test_charger_truth.py`: ghost flip in 3 observations and DL-17 moves to STN-A; derated plan costs more
minutes; an invalid outcome goes to `rejected.v1`.

**Limits.** Sessions are synthetic. Thresholds (3 failures, 60 % power) are demo assumptions, not an OCPI standard.
