# Testing and evaluation

Run everything: `make test` or `.venv/bin/pytest -q tests` (**89 tests**, about 17 s), plus `make condense-check` for the
Condense connector budget and `make smoke` against a running API.

| Test file | What it proves |
|---|---|
| `test_engine_s1.py` | Concept numbers reproduced (ETA 10:30, slack +10, SoC 9.4 %, R 55.4); disruption → late with EV-02 ranked first, V-03 and "wait" rejected; duplicates ignored; malformed → dead letters; clean baseline stays quiet; accepting EV-02 recovers the delivery; stale actions refused by the pipeline; counterfactual prefers acting; waterlogging opens on ≥3 probes and clears on free flow |
| `test_rag.py` | 7 paraphrased dispatcher questions retrieve the correct SOP first |
| `test_connectors.py` | connector manifest within the 10-connector / 10-topic caps; an 11th connector or a foreign topic fails the check; every custom connector folder is listed; partner-gateway routes only `partner.request` and only to HTTPS; open-meteo-feed builds weather and tide events and fails soft offline |
| `test_pulse_city.py`, `test_golden_hour.py`, `test_charger_truth.py`, `test_exchange.py`, `test_vision.py`, `test_impact.py`, `test_warroom.py`, `test_stream_ops.py`, `test_partners.py`, `test_probe_adapter.py`, `test_first_attempt.py`, `test_domino.py`, `test_pipeline_metrics.py`, `test_intents.py`, `test_ops.py`, `test_features_extra.py` | one file per feature; see each file's docstring |

## Checks against the live Condense deployment (29 Nov)
- All 8 Condense nodes Running; consumer groups `outliers_processor-v1`, `outliers_pulse-city-v1`, `outliers_quality-v1`,
  `outliers_notary-v1`, `outliers_partner-gateway-v1` STABLE with one Condense member each.
- Every custom connector's `pipeline.metrics` reports `runtime: condense`; records flow on all six active topics.

## End-to-end checks run against the live server during the build
- Stream → projection → WebSocket → UI (screenshots verified).
- Action loop: 409 on stale version, 422 on infeasible candidate, applied state after accept.
- Automation: every tier observed; partner HTTP calls recorded with responses.
- Integrations: Open-Meteo and OSRM live responses; GeoJSON, ICS and Prometheus outputs.

## Model evaluation (`docs/ml/metrics.json`)
600 held-out scenarios, disjoint seeds from training:

| | GPS/deadline only | Rule engine | ML |
|---|---|---|---|
| ETA MAE (min) | 12.36 | 4.36 | 3.42 |
| Late F1 | 0.18 | 0.855 | 0.882 (AUC 0.962) |

Reproduce: `python -c "import backend.app; from backend.app.ml.models import train; print(train())"`.
These numbers describe the simulator, not real-world performance.
