# Pipeline SLO & data-quality scorecard

`GET /api/quality` (Health tab):
- **Latency** per event from ingestion to committed projection: p50 / p95 / p99 against the concept target of
  p95 ≤ 3 s. Observed on S1: p95 ≈ 11 ms in-process (browser render adds network and paint).
- **Data quality**: rejected and duplicate rates, provisional trips.
- **Feed freshness**: last-event age vs each feed's expected cadence → fresh / late / stale. After the 7-minute
  scenario ends, feeds honestly turn stale.

Prometheus equivalents are exported at `/metrics`.
