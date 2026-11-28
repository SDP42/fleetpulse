# pulse-city: the second Condense transform

`condense/pulse-city/` is a separate custom transform on the same raw topics. Same pattern as the main one
(pure `handle()`, Kafka runner, Dockerfile, tests). It adds city packs without new topics.

| Pack | Problem and who it helps | Rule (all in Condense) | Where you see it |
|---|---|---|---|
| **Tide + rain flood risk** | Mumbai floods when heavy rain meets a high tide; fleets, commuters and the ward learn too late | per low-lying cell `F = 0.45·rain + 0.35·tide + 0.20·probe collapse`, open ≥ 0.6 for 2 windows, clear < 0.4 for 3. Tide is the **live Open-Meteo Marine forecast**, so risk opens before the water arrives | City page "Flood risk ahead" with the live tide curve; Ward War-Room gets a `flood_risk` cell before the crowd-sensed `hazard_cell` |
| **Cargo Shield** | cargo theft and tracker tampering | GPS teleport, impossible speed, frozen fix, battery drain while parked, night stop 22:00–05:00 IST | `security.alert` in the City panel; ShieldSure gets a `security_review` |
| **Heat & air exposure** | drivers outside the cab in heat or bad air | minutes stopped in the last hour × max(heat, AQI factor) → cool-down suggestion | `welfare.heat` advisory (never a medical claim) |
| **Duty hours** | fatigue from long unbroken driving | > 150 min driving without a 10 min stop → break suggested | `welfare.duty` advisory |

**Measured on the simulator (28 Nov):** Scenario Lab "high tide" + "rain 45" opened `flood.risk` on all three
low-lying cells and reached Ward War-Room. The crowd-sensed hazard on LBS Marg followed later. "GPS spoof" on EV-07
raised `GPS_TELEPORT`.

**Runtime honesty.** Until pulse-city is deployed in the Condense workspace, the API runs the same code in-process
(`runtime: in-process` in its `pipeline.metrics`). It steps aside automatically as soon as a deployed pulse-city
reports metrics.

Tests: `tests/test_pulse_city.py` (9 cases: components, hysteresis, each rule, quiet normal driving, metrics).
