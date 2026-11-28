# ML second opinion (ML + DL)

| Model | Type | Predicts |
|---|---|---|
| ETA correction | HistGradientBoosting regressor | True lateness (minutes) |
| Late classifier | MLP neural network (32→16, scaled inputs) | P(delivery late) |

**Features** (18) are produced by the real stream processor: R and its six components, slack, km,
arrival SoC, travel and bay-wait breakdown, provisional flag, rain intensity, probe count, observed
speed ratio, missing bay feed, harsh events.

**Training data.** 2,400 labeled scenarios from `generator/fleetpulse_generator/dataset.py` (ADR-007);
evaluation on 600 disjoint seeds. Results in [`docs/ml/metrics.json`](../ml/metrics.json):

| Metric | GPS/deadline only | Rule engine | ML |
|---|---|---|---|
| ETA MAE (min) | 12.36 | 4.36 | **3.42** |
| Late detection F1 | 0.18 | 0.855 | **0.882** (AUC 0.962) |

Fusing signals is what triples accuracy versus GPS alone; ML adds a further 22 % by learning rain and
feed-gap effects. `R ≥ 60` has low recall as a late detector by design — R is a review priority.

**Serving.** Trip responses include `ml.p_late`, `ml_lateness_min` and `eta_correction_min`; the dock shows
them beside the rule risk. Retrain: `python -c "import backend.app; from backend.app.ml.models import train; train()"`.
