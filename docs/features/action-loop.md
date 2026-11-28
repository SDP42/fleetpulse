# Dispatcher action loop

1. Dispatcher clicks **Review & accept** → confirmation dialog states the sandbox nature.
2. `POST /api/runs/{run}/actions` with `request_id`, `candidate_id`, `expected_version`.
3. API checks: identical `request_id` → prior result; stale version → **409**; candidate not offered or
   infeasible → **422**; otherwise records the action (status `accepted`).
4. The command is injected as an `action.review` event into `raw.ops` — it flows **back through the
   pipeline**, which re-checks the version itself and recomputes the trip.
5. New `trip.state` shows `last_action.status = applied`; alert resolves; automation queues the e-way bill
   Part-B update for approval.

"Accepted" (API) and "applied" (pipeline) are deliberately separate UI states. Tested in
`test_accepting_reassignment_recovers_the_delivery` and `test_stale_action_is_refused_by_the_pipeline`.
