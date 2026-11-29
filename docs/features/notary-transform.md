# Notary transform (`fleetpulse-notary`): tamper evidence inside the stream

**Problem.** The app's audit ledger proves the app did not alter its own records, but the proof lives in the app. An
insurer, shipper or auditor wants proof that the alerts and partner requests they act on are exactly what the stream
produced, computed somewhere the app cannot rewrite.

**Who benefits.** Partners receiving evidence (insurer, shipper, tax desk), auditors, and judges asking "what does
Condense guarantee here?". This is the "Kill-Switch Proof" idea from `docs/next/IDEATION-2.md`, built.

**How it works (a Condense custom transform).**
- Consumes `alerts.v1` and `workflow.v1`. Every decision-bearing record (alerts, city hazards, quality drift, partner
  requests, workflow items) becomes a leaf: SHA-256 of its canonical JSON (sorted keys, no whitespace). Pipeline
  telemetry (`pipeline.metrics`, `trip.state`, scorecards, checkpoints) is not sealed.
- Duplicates from at-least-once delivery are sealed once (event-ID set).
- Every 20 records, or 15 s with anything pending, it seals a checkpoint: a Merkle root (pairwise SHA-256, last node
  duplicated on odd levels), the previous checkpoint's hash, and `hash = SHA-256(seq | root | prev | count)`. Checkpoints
  form a chain from a genesis of 64 zeros.
- Emits `ledger.checkpoint` on `state.v1` with the leaf list (event IDs, topics, leaf hashes).

**Verification, two independent ways.**
- **Server:** `GET /api/notary/{seq}/verify` re-hashes every record from the app's own event log, rebuilds the root and
  the chained hash. A changed record shows *mismatch*, a dropped one *missing*.
- **Browser:** `/notary` fetches the canonical records and recomputes every hash with WebCrypto, so the check does not
  trust the server. The **tamper drill** changes one digit of one record in the browser and draws the red path from that
  leaf up to a root that no longer matches.

**Where in the code.** `condense/fleetpulse-notary/` · `backend/app/stream_ops.py` (`verify`, `leaf_payloads`) ·
`backend/app/routers/streamops.py` (`/api/notary`, `/verify`, `/leaves`) · `landing/src/apps/pages/Notary.tsx` ·
tests in `tests/test_stream_ops.py` (Merkle shapes, chain linking, tamper detection, time seal).

**Limits.** The chain head is not anchored outside Condense (a public timestamp or a partner co-signature would close
that). Checkpoints are kept in memory by the app (last 300) and in the event log.
