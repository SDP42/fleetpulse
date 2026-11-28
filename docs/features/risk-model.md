# Explainable risk model

`R = 100 × (0.35·D + 0.20·H + 0.15·E + 0.10·C + 0.10·L + 0.10·S)` — an ordinal **review priority**, not a probability.

| Component | Definition (`risk.py`) |
|---|---|
| D deadline pressure | `clip((15 − slack_min) / 30)` |
| H health anomaly | sustained temperature (≥30 s), vibration, fault codes; critical faults bypass the score |
| E energy deficit | `clip((reserve − arrival_soc) / reserve)`; not applicable to diesel → weights renormalized |
| C congestion | `clip(1 − mean/baseline)`, halved unless ≥3 distinct probe vehicles |
| L loading uncertainty | expected bay wait / 15 min; unknown feed = 0.5 (unknown is not "free") |
| S safety pattern | weighted harsh events in 5 min / 5 |

**Bands.** <35 routine · 35–59 monitor · 60–79 high · 80+ urgent. Alerts open after 30 s sustained
(critical immediately) and resolve after 60 s at least 5 points below the threshold — hysteresis stops flapping.

**Verified.** The concept's worked example (D .90, H .20, E .06, C .70, L .80, S .40) gives exactly 55.4
(`test_worked_risk_example`).

**Limits.** Weights are demo settings and may double-count correlated delay; ML is reported separately (ADR-004).
