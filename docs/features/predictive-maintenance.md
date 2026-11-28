# Predictive maintenance (time-to-threshold)

`GET /api/ops/maintenance` fits a least-squares trend to each vehicle's recent temperature (engine or battery)
and vibration on the scenario clock and projects **minutes to warning and critical** thresholds, with confidence
from R² and sample count. Actions: *pull from service now* (critical ≤ 5 min), *inspect before next dispatch*
(< 30 min), *plan inspection at end of shift* (warning < 30 min), else monitor.

Example: V-03 at 110 °C rising 3.6 °C/min → critical in ~1.4 min → pull now. Demo thresholds; not a certified prognostic.
