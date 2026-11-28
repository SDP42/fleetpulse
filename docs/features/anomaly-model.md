# Health anomaly model

IsolationForest per vehicle profile (diesel: engine temp, RPM, vibration, aux voltage; EV: battery temp,
SoC, speed), trained at startup on 4,000 synthetic *normal* readings with physically plausible
correlations (e.g. temperature rises with RPM). It flags unusual combinations before a single threshold trips.

Observed: V-03 (110 °C, 0.82 g) → 0.75 flagged; EV-07 hot battery → 0.62 flagged; a normal diesel reading → 0.0.
Endpoint `GET /api/ai/anomalies`; used by the copilot's `vehicle_health` tool. Not a certified diagnostic.
