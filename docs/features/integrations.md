# Integrations: real services, partner clones and open exports

FleetPulse connects to other apps so each side gets value. Where a real service is free and openly
licensed we use it directly; where it needs a contract or credentials we built a **working clone** with
the same request/response shape, so switching to the real provider is a configuration change.

## Real, free, licensed services

| Service | License | Used for | Code |
|---|---|---|---|
| Open-Meteo forecast API | CC BY 4.0, no key | Live Mumbai rain → `weather.rain` event (`POST /api/integrations/weather/inject`) | `integrations/realworld.py` |
| OSRM public router (OpenStreetMap) | ODbL | Real road distance/time to chargers and stops | `integrations/realworld.py` |
| OpenStreetMap charging stations (Overpass) | ODbL | Nearest public chargers, routed with OSRM | `scripts/fetch_osm_chargers.py`, `features/geo.py` |
| Claude API | Commercial | Copilot reasoning (optional; offline planner otherwise) | `ai/copilot.py` |

Both online services are cached (weather 10 min, routes 1 h) and fail soft with `source: "fallback"`.

## Partner sandbox (clones)

`/sandbox/*` (`integrations/sandbox.py`) — in-memory, synthetic, labelled `sandbox: true`.

| Clone | Modelled on | Called when |
|---|---|---|
| `POST /sandbox/ocpi/2.2.1/commands/RESERVE_NOW` | OCPI 2.2.1 command module | Charger soft-hold executes |
| `POST /sandbox/ewaybill/v1.03/ewayapi/VEHEWB` | NIC e-way bill Part-B vehicle update | Reassignment filing approved |
| `POST /sandbox/insurer/v1/fnol` | Insurer FNOL intake | FNOL approved |
| `POST /sandbox/dealer/v1/bookings` | Dealer service booking | Slot drafted / vehicle removed from service |
| `POST /sandbox/messaging/v1/messages` | SMS/WhatsApp gateway | Customer ETA notice executes |
| `POST /sandbox/yard/v1/holds` | Bay & yard manager | Bay soft-hold executes (conflicts detected) |
| `POST /sandbox/city/v1/alerts` | City control room inbox | Waterlogging broadcast executes |

Inspect what each partner received: `GET /sandbox/{cpo|ewaybill|insurer|dealer|messages|yard|city}/inbox`.
**Go live** by setting `FP_CPO_URL`, `FP_EWB_URL`, `FP_INSURER_URL`, `FP_DEALER_URL`, `FP_MSG_URL`,
`FP_YARD_URL`, `FP_CITY_URL`. A reset starts a clean sandbox.

## Open-format exports (work with existing tools)

| Endpoint | Opens in |
|---|---|
| `GET /api/export/fleet.geojson` | QGIS, kepler.gl, geojson.io, Google My Maps |
| `GET /api/export/service-bookings.ics` | Google / Outlook / Apple Calendar |
| `GET /metrics` | Prometheus → Grafana dashboards |
| `FP_WEBHOOK_URL` | Slack / Discord / Teams incoming webhook — approval requests and city alerts |

Registry with live status: `GET /api/integrations`.

## Verified end to end (S1 run)
Bay hold → yard clone (hold id) · OCPI ReserveNow → accepted · customer notice → message id ·
city alert → ticket · dealer drafts → bookings (visible in the ICS feed) · approved e-way bill →
NIC-style response with validity.
