# pulse-city (second Condense custom transform)

City packs on the same stream, decided inside Condense. Consumes `<prefix>raw.vehicle.v1` and `<prefix>raw.context.v1`;
produces to `<prefix>alerts.v1`, `<prefix>workflow.v1` and `<prefix>state.v1`. No new topics.

| Rule | Event type out | Logic (see `pulse_city/engine.py`) |
|---|---|---|
| Tide + rain flood risk | `flood.risk` / `flood.risk_cleared` (alerts) + `partner.request` to `city` | per low-lying hotspot `F = 0.45·rain + 0.35·tide + 0.20·probe collapse`; open at F ≥ 0.6 for 2 evaluations, clear after 3 below 0.4. The tide term uses the live Open-Meteo Marine forecast, so the risk can open **before** the water arrives |
| Cargo Shield | `security.alert` (alerts) + `partner.request` to `insurer` | GPS teleport (> 2 km in < 10 s), impossible implied speed (> 150 km/h), frozen fix while reporting speed, ≥ 3 % battery drop while stationary, stop > 10 min between 22:00 and 05:00 IST |
| Heat & air exposure | `welfare.heat` (alerts) | minutes stopped in the last hour (driver likely outside the cab) × max(heat factor from apparent temperature ≥ 32 °C, air factor from US AQI ≥ 150) → cool-down suggestion. Advisory, never a medical claim |
| Duty hours | `welfare.duty` (alerts) | continuous driving > 150 min without a ≥ 10 min stop → break suggested |
| Metrics | `pipeline.metrics` (state, key `pipeline`, transform `pulse-city`) | counters, outputs per rule, p95 ms, runtime |

Validation and dead-lettering stay with `fleetpulse-processor`; pulse-city reads only the event types it needs.
Every output carries `rule_version`, `config_version`, `requires_human_review: true` and `simulated: true`.

Deploy like the main transform (Applications → build from this folder → Pipeline → Add custom transform), with the
same masked Kafka variables plus `FP_RUNTIME=condense`. Consumer group: `<prefix>pulse-city-v1`. Until it is deployed,
the API runs the same code in-process and labels it `runtime: in-process`.

Tests: `tests/test_pulse_city.py`.
