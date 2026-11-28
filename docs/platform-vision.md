# FleetPulse as a multi-solution mobility platform

**One streaming core — 9 Kafka topics and one Condense transform — with domain "packs" that each solve a different
mobility problem for its own persona.** Delivery disruption (DL-17) is the flagship pack; the same signals (GPS, CAN,
battery, weather, roads, infrastructure, people's reports) power the others.

## Packs (priority order)

| Pack | Persona | Pain (source) | Stream detects → action | Signature feature |
|---|---|---|---|---|
| Delivery disruption (built) | Dispatcher, driver, customer | Separate alerts, missed promises | Fused risk → ranked feasible recovery | Closed-loop recovery with tiered automation |
| Monsoon flood resilience | City / BMC control room | 30 problem spots after June rains; Hindmata, Sion, Wadala flood yearly ([FPJ](https://www.freepressjournal.in/mumbai/mumbai-monsoon-2025-bmc-chief-bhushan-gagrani-inspects-flood-prone-areas-after-hindmata-sion-wadala-hit-by-waterlogging)) | Clustered speed collapse + rain → flood cell, reroute all packs, alert ward | Fleet-probe flood map (built: crowd-sensed hazards) |
| Emergency green corridor | 108 dispatcher, traffic police | Avg response 134.5 min across Maharashtra districts ([Sci Rep](https://link.springer.com/10.1038/s41598-023-48713-1)) | Ambulance ETA per junction → pre-empt junction, clear lane | Golden-hour hospital chooser |
| E-bus operations | BEST depot controller | ~2,743 buses, ridership fell to ~20 lakh/day ([Dialogue Earth](https://dialogue.earth/en/?p=60148206)) | Headway collapse → hold / skip-stop | Charge-aware headway control |
| 2-wheeler gig + battery swap | Rider ops, swap operator | 95M+ swaps, 1,600+ stations (company figures, [Inc42](https://inc42.com/features/inside-battery-smarts-playbook-for-building-battery-swapping-network-across-50-cities/)) | SoC curves → reserve swap slot, rebalance | Swap-demand forecast (time-series model) |
| Gig-worker heat welfare | Platform trust & safety | ~25,000 suspected heatstroke cases, 56 deaths, Mar–May 2024 ([Al Jazeera](https://www.aljazeera.com/news/2024/6/15/working-in-hellfire-gig-workers-bear-the-brunt-of-indias-heatwave)) | Exposure × apparent temperature × AQI → forced cool-down | Heat-stress welfare score (live Open-Meteo) |
| School bus safety | Parents, school transport head | 38 % of children report no GPS/CCTV on their bus ([Siasat](https://www.siasat.com/hc-issues-guidelines-mandating-mp-school-buses-to-have-gps-tracking-cctv-3143181)) | Overspeed, deviation → parent + school alert | Last-child-off check |
| Pharma cold chain | QA head | Documented freeze exposure in transit ([PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC7268609)) | Temperature drift + delay → reroute to cold store | Stability-minutes countdown |
| Kerb & parking | City, fleets | 51 lakh vehicles, 30,135 BMC lot spaces ([Lokmat](https://www.lokmattimes.com/business/mumbais-missing-infrastructure-why-parking-can-no-longer-be-ignored-a475/)) | Bay occupancy → dynamic kerb booking | Built on the bay-booking pack |
| Insurance UBI / FNOL | Insurer | Manual claim intake | Crash event → FNOL with context | Built: FNOL packet + replay |

## Free live data (tested 28 Nov 2026)

Open-Meteo forecast, air quality, flood (GloFAS) and marine (tides) — no key, CC BY 4.0 · OSRM routing and
OpenStreetMap data — ODbL · OpenSky live aircraft over Mumbai — 400 anonymous credits/day · GDACS cyclone/flood
alerts · USGS earthquakes · Nominatim (1 req/s). No free keyless live traffic feed exists for India, so congestion
is crowd-sensed from the fleet and labelled as such.

## Pre-trained models (offline, free)

Chronos-Bolt (Apache-2.0) for zero-shot demand forecasts · bge-small (MIT, in use) for retrieval · faster-whisper
(MIT) for voice reports · River / IsolationForest for streaming anomalies. YOLO models are AGPL — avoid for product use.

## Kafka as the workflow backbone (9 of 10 topics)

| Topic | Pattern |
|---|---|
| `raw.vehicle` · `raw.ops` · `raw.infra` · `raw.context` | Event inputs, one per signal family; packs tag `event_type` |
| `state` | Event-carried state transfer: every trip state carries its full snapshot and lineage |
| `alerts` | Cases and city hazards |
| `workflow` | Every automation decision, approval, expiry and partner call (saga steps, idempotent ids) |
| `ml` | Model predictions per trip-state version |
| `rejected` | Dead letters with reasons |

Consumer groups per persona app read the same topics at their own pace; replay = resetting a group's offset,
which powers the counterfactual / digital-twin replay.
