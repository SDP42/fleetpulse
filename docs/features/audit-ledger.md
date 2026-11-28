# Tamper-evident audit ledger

**Problem.** Shipper, carrier and insurer each keep their own logs and dispute each other's records.

**How** (`backend/app/ledger.py`). Every consequential event (dispatcher actions, automation outcomes,
partner calls, alert and hazard lifecycle, lab injections, customer choices, driver reports) is appended as
`hash = sha256(prev_hash ‖ canonical JSON)`. Changing or deleting any entry breaks every later hash.

**Verify.** `GET /api/ledger/verify` recomputes the chain → `{valid, entries, head}`; the Health tab shows it.
`tests/test_features_extra.py::test_ledger_detects_tampering` edits entry 3 and checks the break is detected at seq 3.

**Limit.** A single-node chain proves integrity, not independent custody; publishing the head hash to partners
(or anchoring it periodically) would add that.
