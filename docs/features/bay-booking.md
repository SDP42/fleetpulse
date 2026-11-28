# Loading-bay booking (atomic holds)

Implements the spec's acceptance test: *two dispatchers request the same overlapping slot; the server commits
one hold, the other receives refreshed availability.*

- Half-open UTC intervals `[start, end)`; capacity per bay; vehicle-length fit; dwell limit.
- One critical section: expire stale holds → count overlaps → record hold (10-min expiry) → ledger entry.
- `request_id` makes retries idempotent (200 replay). Conflicts return **409** with up to three free alternatives.
- `POST /api/ops/yard/holds`, `POST /api/ops/yard/holds/{id}/convert|release`, `GET /api/ops/yard`.

**Tested.** Five concurrent requests for the same slot → exactly one 201, four 409s with alternatives.
