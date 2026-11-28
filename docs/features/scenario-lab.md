# Scenario Lab

Inject disruptions into the **live** pipeline. Each becomes ordinary input events, so it travels through
validation, correlation, risk, automation, partner calls and the ledger like real sensor data.

| Kind | Events produced |
|---|---|
| road_closure / road_recover | `road.status` with 5 probe vehicles |
| bay_blocked / bay_free | `zone.status` |
| charger_offline / charger_online | `charger.status` |
| flood | heavy `weather.rain` + 4 crawling partner probes at a hotspot |
| battery_overheat | `vehicle.ev` with a temperature spike |
| harsh_braking | 3 × `driving.event` |
| rain | `weather.rain` (mm/h) |

**Plain-English commands** (`POST /api/lab/command`): a deterministic parser understands phrases such as
"flooding near Sion", "close SEG-12", "bay Z-1 blocked 25 min", "station B offline", "EV-07 overheating",
"rain 40". Live Open-Meteo rain can be injected with one click.

**UI.** Automation Center → Lab tab (command box + one-click buttons).
