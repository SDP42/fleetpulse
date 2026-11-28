# Testing and evaluation

Run everything: `.venv/bin/pytest -q tests` (18 tests, ~2 s).

| Test file | What it proves |
|---|---|
| `test_engine_s1.py` | Concept numbers reproduced (ETA 10:30, slack +10, SoC 9.4 %, R 55.4); disruption → late with EV-02 ranked first, V-03 and "wait" rejected; duplicates ignored; malformed → dead letters; clean baseline stays quiet; accepting EV-02 recovers the delivery; stale actions refused by the pipeline; counterfactual prefers acting; waterlogging opens on ≥3 probes and clears on free flow |
| `test_rag.py` | 7 paraphrased dispatcher questions retrieve the correct SOP first |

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
