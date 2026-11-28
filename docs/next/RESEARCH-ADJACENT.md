# Research: adjacent problems, free licensed data, and wiser use of Condense

> **Planning document.** Written during the build to decide what to make. Not everything here was built: see the README section *Built vs planned* for what actually runs.


Written Sat 28 Nov 2026, ~19:30 IST. Feature freeze is **Sun 29 Nov, 17:00 IST**. This is a research input, not a plan
of record. It builds on `IDEATION.md`, `IDEATION-2.md` and `docs/platform-vision.md`, and avoids repeating their specs.

**Hard limits every proposal here respects**

- Condense-managed Kafka, team prefix `outliers_` on every topic **and consumer group** (rules §7).
- 9 of 10 topics used. **No new topics.** Only new `event_type` values inside the existing topics. A new *input* type
  must also be added to `contracts.INPUT_TYPES` and `validate.RULES`, or stage B sends it to `rejected.v1`.
- At most 10 connectors per workspace (hard rule, §7/§16); plan for at most 5.
- Topics have 2 partitions, replication 1 and 30-minute retention. No compaction.
- Shared cluster with fair use: throttle generators, no load tests. Rules §7 also say other participants may be able to
  reach the broker, so **never put personal data or credentials on a topic**.
- Detection and scoring live in a Condense transform (`fleetpulse-processor`, or a second transform). The backend
  only projects results and records commands.
- Keys and credentials go only in `.env`.
- Draft applications in the Condense workspace are deleted after 3 hours of inactivity (rules v1.1), so commit
  transform code as you go.

---

## Task A. Adjacent problems with the same shape

**The shape we already solve:** several siloed real-time signals go into one stateful transform, which makes one
explainable decision with points per factor and constraint checks. That decision then goes out as tailored evidence to
several parties, whose replies come back as events and change the decision.

Each problem below reuses that pipeline: the same envelope, validation, windows, reason codes, the partner router
(stage F) and the reply loop (stages B/E). It adds a few event types and one scoring rule.

### Summary ranking

| Rank | Problem | Live real data in the demo? | Effort | Why it ranks here |
|---|---|---|---|---|
| 1 | Monsoon high-tide + rain waterlogging (Mumbai) | **Yes**: Open-Meteo tide + rain, both live (verified today) | 2 h | Mumbai's signature mobility pain. Two live feeds fused with fleet probes. Ward War-Room clone already exists. |
| 2 | Gig-rider heat and air exposure | **Yes**: Open-Meteo apparent temperature + AQI (already wired) | 2 h | Strong human impact. Reuses the live feeds we already call. |
| 3 | Pollution-emergency diesel goods-vehicle bans (GRAP-style) | **Yes**: live AQI (Open-Meteo, optionally CPCB via data.gov.in) | 1.5 h | A real policy, decided in the stream, that pushes work to EVs. Plays to an EV-heavy fleet. |
| 4 | Ambulance / 108 green corridor | Partly (OSM ambulance stations + hospitals as a snapshot) | 3 h | Biggest "impact" story. More build work. |
| 5 | Pharma / vaccine cold chain | No (synthetic reefer) | 2 h | Clear evidence chain. The shipper clone shows it well. |
| 6 | Port gate truck queues (JNPA) | No | 2.5 h | India-specific, measurable (4–6 h gate-to-gate). |
| 7 | Toll plaza dwell: proof for the 100 m free-pass rule | Partly (OSM toll booths) | 1.5 h | Cheap, novel evidence packet. |
| 8 | Festival road closures (Ganesh visarjan) | No (closure plan is synthetic, modelled on 2025 advisories) | 1.5 h | Strong Mumbai story. Reuses `partner.city.closure`. |
| 9 | Municipal garbage truck missed pickups | No | 2 h | City persona. Reuses the delivery-plan machinery. |
| 10 | School bus safety: last child off | No (OSM schools for zones) | 2 h | Emotional story. Needs careful no-PII design. |
| 11 | Two-wheeler battery-swap stations | No | 2 h | Reuses the charger model. Overlaps the existing energy story. |
| 12 | BEST e-bus bunching + charge-aware headways | No (no open BEST GTFS) | 3 h | Good fit, but most effort and no open data. |

The detail for each follows. In "topic → event_type", inputs are on `raw.*` topics and outputs on
`state` / `alerts` / `workflow`.

---

### A1. Monsoon high-tide + rain waterlogging (Mumbai)

- **Problem and who suffers.** Mumbai floods when heavy rain coincides with a high tide, because storm-water outfalls
  can't drain into the sea. BMC lists 30 problem spots after the June rains. Hindmata, Sion and Wadala flood every year
  ([FPJ, 2025](https://www.freepressjournal.in/mumbai/mumbai-monsoon-2025-bmc-chief-bhushan-gagrani-inspects-flood-prone-areas-after-hindmata-sion-wadala-hit-by-waterlogging)).
  Who suffers: delivery fleets (stranded vans; flood water damages EV batteries), commuters, and the ward control room,
  which learns of flooding late.
- **Signals reused.** `weather.observation` / `weather.rain` (raw.context, live Open-Meteo), segment speed collapse from
  fleet probes (the existing crowd-sensed hazards), `HOTSPOTS` reference data, and `partner.city.closure` / `ack`.
- **New event types.** `tide.observation` (raw.context: hourly `sea_level_height_msl` from the Open-Meteo Marine API,
  keyed `area`); `flood.risk` (alerts: per hotspot, with components); `flood.risk_cleared` (alerts).
- **Transform rule.** For each low-lying hotspot, `F = 0.45·rain_norm(mm/h over 30 min) + 0.35·tide_norm(height vs
  the day's range, over the next 2 h) + 0.20·probe_collapse(share of probes below 30 % of baseline speed in that
  cell)`. Open `flood.risk` when F ≥ 0.6 for 2 windows in a row, and resolve it after 3 windows below 0.4 (the same
  hysteresis as trip alerts). Any open trip whose route crosses a cell at risk gets the reason code `FLOOD_TIDE_WINDOW`,
  and any EV route through it fails a hard constraint (`WADING_RISK`). Stage F sends a `partner.request` to `city`
  with the cell, components and probe count, but no vehicle IDs. The tide term is *forecast*, so the alert can fire
  **before** the water arrives.
- **Clone / persona.** Ward War-Room (`city` party). The dispatcher sees the reroute.
- **Demo moment.** A tide curve on the War-Room tile is drawn from **live Open-Meteo data** (today: +2.1 m at 00:00,
  −1.2 m at 18:00). Scenario Lab adds 40 mm/h of rain at the next high tide → Hindmata turns amber 90 minutes ahead →
  DL-23's route bends away → the ward acknowledges → the cell clears.
- **Effort.** ~2 h. One fetcher in `raw.context`, one scoring function in stage D, and a UI tile.
- **Caveat to state on screen.** Open-Meteo says marine data is "not suitable for coastal navigation", and the tide
  model runs at about 8 km. Label it "tide forecast (model)".

### A2. Gig-rider heat and air exposure

- **Problem and who suffers.** About 25,000 suspected heatstroke cases and 56 deaths in March–May 2024; gig riders work
  in it all day ([Al Jazeera](https://www.aljazeera.com/news/2024/6/15/working-in-hellfire-gig-workers-bear-the-brunt-of-indias-heatwave)).
  Who suffers: two-wheeler riders, and the platform's trust-and-safety team.
- **Signals reused.** `vehicle.gps` (moving minutes), `weather.observation` (live apparent temperature), live AQI
  (Open-Meteo CAMS), `delivery.plan` (remaining drops).
- **New event types.** `rider.break` (raw.ops: the rider confirms a cool-down from the driver PWA);
  `welfare.exposure` (state: a rolling exposure index per rider); `welfare.cooldown_due` (alerts).
- **Transform rule.** Exposure accumulates per minute of riding:
  `ΔX = max(0, apparent_c − 32)/8 + max(0, aqi − 150)/150`. It decays during stops and resets on `rider.break`.
  When X ≥ 1.0 and moving minutes since the last break are ≥ 90, emit `welfare.cooldown_due`. Stage E then adds a
  "15-min cool-down at nearest shade/charger" option, re-plans the next drops (passing the reserve and SLA checks), and
  sends the shipper `partner.request` "ETA +15 min, welfare break". The reason codes are `HEAT_EXPOSURE` and
  `AIR_EXPOSURE`.
- **Clone / persona.** PulseChat (the customer sees an honest "+15 min, rider safety break") and the shipper desk
  (penalty waived for a welfare break). The driver PWA shows the prompt.
- **Demo moment.** A live "feels like 34 °C, AQI 160" chip from Open-Meteo → the exposure bar on rider R-04 fills →
  the break is enforced → the customer's ETA moves with a stated reason → the shipper waives the penalty.
- **Effort.** ~2 h.

### A3. Pollution-emergency bans on diesel goods vehicles (GRAP-style)

- **Problem and who suffers.** In Delhi-NCR, the Commission for Air Quality Management's Graded Response Action Plan
  (GRAP) bans the entry of older diesel goods vehicles at its higher stages
  ([CAQM](https://caqm.nic.in/)). Fleets learn of it from the news and from fines. Who suffers: fleet dispatchers,
  shippers and the traffic police.
- **Signals reused.** Live AQI, the vehicle profile (`fuel`, emission class in `reference.py`), `delivery.plan`, and
  the handoff and option machinery.
- **New event types.** `policy.air_stage` (raw.context: stage 1–4 with an effective time, either from a synthetic
  "city order" button or derived from AQI thresholds and labelled as derived); `plan.policy_conflict` (alerts).
- **Transform rule.** When the stage is ≥ 3, every trip assigned to a vehicle whose profile is banned at that stage, and
  whose route enters the policy polygon after the effective time, gets the hard constraint `AIR_POLICY` (infeasible).
  Stage E ranks an EV handoff or a reorder before the effective time, and emits `plan.policy_conflict` with the count
  of affected trips and the kg of CO2e avoided by the swap (the GLEC ledger already exists).
- **Clone / persona.** Ward War-Room (city issues the order: `partner.city.ack`), shipper, e-way bill (a vehicle
  change → Part-B update, already built).
- **Demo moment.** The AQI chip crosses 300 → the city tile issues "Stage III from 08:00" → 3 diesel trips turn
  hatched → EV handoffs appear → the e-way bill clone updates Part-B. That's 15 s, and it shows multiple parties.
- **Effort.** ~1.5 h. It reuses the existing `ZONE_POLICY` idea from IDEATION-2 #8.

### A4. Ambulance (108) green corridor

- **Problem and who suffers.** One study measured an average ambulance response time of 134.5 min across Maharashtra
  districts ([Sci Rep 2023](https://link.springer.com/10.1038/s41598-023-48713-1)). Who suffers: patients, 108
  dispatchers and traffic police.
- **Signals reused.** Probe speeds per segment (the congestion factor), OSRM routes, `partner.city.*`, and fleet van
  positions.
- **New event types.** `emergency.dispatch` (raw.ops: synthetic incident, ambulance id, destination hospital);
  `emergency.corridor` (workflow: ordered junction list with ETA per junction); `vehicle.yield_advisory` (alerts: fleet
  vans within 300 m of the corridor in the next 3 min); `partner.city.corridor_open` / `corridor_close` (raw.ops).
- **Transform rule.** For each active dispatch, compute the ambulance ETA per segment from live probe speeds, and choose
  the hospital that minimises ETA plus a capacity penalty (synthetic beds). Mark the junctions the ambulance reaches
  within 5 min as `pre-empt`. Join against fleet van positions to make yield advisories, and pause non-urgent fleet
  reroutes through the corridor. Close everything on arrival or after a timeout. Reason codes: `GOLDEN_HOUR`,
  `CORRIDOR_ACTIVE`.
- **Clone / persona.** "Lifeline 108" (new, small) and Ward War-Room. The driver PWA shows the yield prompt.
- **Data.** Real hospital and ambulance-station locations from an OSM snapshot (`amenity=hospital`,
  `emergency=ambulance_station`, ODbL).
- **Demo moment.** An ambulance icon gets a glowing corridor; junctions turn green in sequence; 4 fleet vans get
  "yield" toasts; the time saved is shown with a "simulated" label.
- **Effort.** ~3 h.

### A5. Pharma and vaccine cold chain

- **Problem and who suffers.** A WHO Bulletin study of 10 Indian states (2012) found that two thirds of vaccine vials
  in the boxes showed evidence of freezing ([WHO Bulletin 2013](https://scielosp.org/article/bwho/2013.v91n12/906-913)).
  Also see [PMC7268609](https://pmc.ncbi.nlm.nih.gov/articles/PMC7268609). Who suffers: the pharma shipper's QA head,
  clinics, the insurer and patients.
- **Signals reused.** The delay/ETA engine, the congestion factor, `vehicle.health` (as a carrier for reefer compressor
  faults), and the SLA evidence pack with its sha256 seal.
- **New event types.** `reefer.temp` (raw.vehicle: cargo temperature, door open, setpoint); `cargo.stability`
  (state: minutes of stability budget left); `cargo.excursion` (alerts); `partner.shipper.quarantine` /
  `release` (raw.ops).
- **Transform rule.** Keep a stability budget per consignment: minutes outside 2–8 °C, weighted by how far out
  (freezing below 0 °C counts double, because it is irreversible for some vaccines). Project it to ETA using the
  current drift slope and the live ETA. If the projected budget at arrival is below 0, emit `cargo.excursion` with the
  options: reroute to the nearest cold store, hand off to a reefer van, or continue and quarantine. Reason codes:
  `COLD_CHAIN_BUDGET`, `REEFER_FAULT`.
- **Clone / persona.** The shipper desk (QuickKart → a "PharmaQA" view) and the insurer (cargo claim with the sealed
  temperature trace).
- **Demo moment.** A countdown "stability: 41 → 12 min" falls faster when the van hits congestion → the transform
  proposes a reefer handoff → the shipper's QA screen shows the sealed temperature evidence.
- **Effort.** ~2 h.

### A6. Port gate truck queues (JNPA / Nhava Sheva)

- **Problem and who suffers.** JNPA's own monthly reports show the average gate-in to gate-out time at the parking plaza
  at **5.7–6.0 h** in 2025 and **4.1–4.8 h** in 2026
  ([JNPA May 2025](https://www.jnport.gov.in/uploads/pdf/ia_report/114/May_2025.pdf),
  [JNPA NLDS June 2026](https://www.jnport.gov.in/uploads/pdf/ia_report/127/NLDS_Report_June_2026.pdf)). Who suffers:
  truckers (unpaid waiting hours), shippers (missed vessel cut-offs) and the terminal yard.
- **Signals reused.** `zone.status` (the terminal gate modelled as a "bay" with capacity), GPS dwell in a geofence, the
  yard clone, and the bay hold/race logic (the "5-way race → 1 hold" already proven).
- **New event types.** `terminal.gate_status` (raw.infra: lanes open, processing rate per hour);
  `appointment.slot` (raw.ops); `gate.queue_forecast` (state); `yard.slot_suggest` (workflow).
- **Transform rule.** Queue model per gate: `wait = queue_len / processing_rate`, with queue length counted from trucks
  dwelling inside the plaza geofence. For each inbound truck, compare its arrival plus forecast wait against the vessel
  cut-off. If it will miss, suggest a different appointment slot, a slower departure (saving fuel and idling), or the
  alternate terminal. Reason codes: `GATE_QUEUE`, `CUTOFF_RISK`.
- **Clone / persona.** The yard clone (gate operator) and the shipper.
- **Demo moment.** A queue bar at "Gate 2" climbs; 3 trucks get "leave 50 min later, same cut-off" advice; their idling
  minutes drop.
- **Effort.** ~2.5 h. It needs a small synthetic port scene.

### A7. Toll plaza dwell: proof for the 100 m free-pass rule

- **Problem and who suffers.** NHAI's 2021 guidelines set a service time of at most 10 s per vehicle, and vehicles
  queued beyond 100 m may pass without paying
  ([Autocar India](https://autocarindia.com/car-news/nhai-issues-new-guidelines-for-waiting-time-at-toll-plazas-420952)).
  Fleets have no evidence when they are charged anyway. Who suffers: fleet finance and drivers.
- **Signals reused.** GPS (speed 0 inside a polygon), the evidence pack and seal, and the ledger.
- **New event types.** `toll.dwell` (state: per crossing, dwell seconds and a queue-length estimate from probe
  positions); `toll.evidence` (workflow: the refund packet).
- **Transform rule.** On entering a toll-plaza polygon (an OSM `barrier=toll_booth` snapshot), start a timer. Estimate
  queue length from the distance between the van's first stop and the booth. If the queue is over 100 m or the dwell is
  over 10 s × the vehicles ahead, emit `toll.evidence` with the GPS trace hash and the cited event IDs.
- **Clone / persona.** Shipper / fleet finance (FleetFin), and the e-way bill desk for highway trips.
- **Demo moment.** The van stops 180 m before the booth; a red "100 m line" draws on the map; a sealed refund packet
  appears. 8 s.
- **Effort.** ~1.5 h. Mostly relevant on intercity legs, so it's a side story for a Mumbai last-mile fleet.

### A8. Festival road closures (Ganesh visarjan)

- **Problem and who suffers.** For Anant Chaturdashi 2025, Mumbai Traffic Police fully closed 84 roads and restricted
  others, and goods vehicles faced restrictions in festival zones for all 10 days
  ([Navbharat Live](https://navbharatlive.com/maharashtra/mumbai/mega-plan-for-traffic-during-mumbai-immersion-84-roads-closed-4000-traffic-police-deployed-1345393.html),
  [FPJ](https://www.freepressjournal.in/mumbai/anant-chaturdashi-2025-mumbai-traffic-police-issues-advisory-ahead-of-ganesh-visarjan-check-restrictions-here)).
  Who suffers: dispatchers whose morning plans break, and customers.
- **Signals reused.** `partner.city.closure` (already closes a segment in stage E), the planned route segments, and
  live probe speeds.
- **New event types.** `closure.plan` (raw.context: segment list plus time windows, published ahead);
  `plan.closure_conflict` (alerts: before the shift starts).
- **Transform rule.** At plan time (`delivery.plan`), intersect each trip's segments × ETA window with the published
  closure windows. Any conflict → re-plan before departure and emit `plan.closure_conflict` with the minutes saved
  versus discovering the closure on the road. During the event, probe speeds confirm or reject each closure
  (`CLOSURE_CONFIRMED` / `CLOSURE_NOT_OBSERVED`), which is a useful honesty signal back to the city.
- **Clone / persona.** Ward War-Room (publishes the plan, receives confirmations), dispatcher.
- **Demo moment.** The City Twin shows a 10-segment procession path appear at 06:00; 5 trips re-plan before
  leaving the depot; "0 vans trapped".
- **Effort.** ~1.5 h.

### A9. Municipal garbage-truck missed pickups

- **Problem and who suffers.** "Garbage not lifted" was the largest complaint category in Mumbai: 4,356 complaints in
  2022. BMC runs 246 of its own collection vehicles plus 1,694 contractor vehicles, and is building a vehicle-tracking
  control room to flag missed bins and route deviations
  ([FPJ](https://www.freepressjournal.in/mumbai/mumbai-bmc-to-setup-control-rooms-to-monitor-vehicle-tracking-for-real-time-waste-collection)).
  Who suffers: residents, ward officers, and contractors who get penalised without evidence.
- **Signals reused.** `delivery.plan` (a route of stops; `kind=collection`), GPS, `delivery.status` (a stop served),
  `vehicle.health` (compactor fault), and the rain/flood cells (A1).
- **New event types.** `collection.stop_missed` (alerts); `collection.fill` (raw.vehicle: compactor load %);
  `partner.city.penalty_proposed` / `penalty_waived` (raw.ops).
- **Transform rule.** A planned stop passes its window + 20 min without a dwell of ≥ 60 s within 30 m → missed. A miss
  is attributed to `ROAD` (probe congestion or a flood cell on the route), `VEHICLE` (fault or full compactor) or
  `CONTRACTOR` (deviation with no external cause). This is the SLA attribution we already do for deliveries. A truck
  that is full before its last stops gets "dump at the nearest transfer station, then resume".
- **Clone / persona.** Ward War-Room (contractor scorecard).
- **Demo moment.** 3 missed stops; 2 are excused automatically (the flood cell from A1), 1 is a contractor deviation
  with a sealed trace.
- **Effort.** ~2 h. Most of it is synthetic route data.

### A10. School bus safety: the last child off

- **Problem and who suffers.** In one survey, 38 % of children said their bus had no GPS or CCTV
  ([Siasat](https://www.siasat.com/hc-issues-guidelines-mandating-mp-school-buses-to-have-gps-tracking-cctv-3143181)).
  Children left asleep on a parked bus is a recurring tragedy worldwide. Who suffers: parents, the school transport
  head, and drivers.
- **Signals reused.** GPS (overspeed, route deviation), `driving.event` (harsh braking), and geofences.
- **New event types.** `bus.boarding` (raw.ops: **anonymous counts only**, `+1` / `−1` per stop, no child identity on
  the shared broker); `bus.occupancy` (state); `bus.child_onboard_after_trip` (alerts, critical);
  `bus.zone_overspeed` (alerts).
- **Transform rule.** Occupancy = Σ boardings − Σ alightings. If the trip has ended (depot geofence, ignition off), the
  count is above 0 and 2 min have passed → critical alert (bypasses hysteresis). Overspeed inside a school-zone polygon
  (an OSM `amenity=school` snapshot buffered by 150 m) between 07:00 and 09:30 → advisory. Deviation more than 500 m
  from the planned route for more than 2 min → parent and school notification.
- **Clone / persona.** PulseChat as the "parent channel", and a school transport desk.
- **Demo moment.** The bus reaches the depot; the occupancy chip says 1; within 2 s the school and driver get a red
  alert.
- **Effort.** ~2 h. A privacy note on screen helps here.

### A11. Two-wheeler battery-swap stations

- **Problem and who suffers.** Swap networks run 1,600+ stations (company figures,
  [Inc42](https://inc42.com/features/inside-battery-smarts-playbook-for-building-battery-swapping-network-across-50-cities/)).
  Riders reach a station that has no charged packs. Who suffers: riders, the swap operator and the fleet.
- **Signals reused.** `charger.status` (a station with `kind=swap`, ports = pack slots), `vehicle.ev` SoC, the CPO
  reservation saga (`partner.cpo.slot_confirmed` / `rejected`), and the energy factor E.
- **New event types.** `swap.inventory` (raw.infra: charged / charging / empty packs); `swap.reserve` (workflow);
  `swap.rebalance_suggested` (workflow).
- **Transform rule.** Forecast demand per station over 30 min from the SoC curves of riders heading toward it. If
  forecast demand exceeds charged packs plus the packs that finish charging in that time, then (a) send reservations to
  the riders with the lowest SoC first, (b) send the rest to the next station, and (c) suggest a rebalance van run.
  Reason codes: `SWAP_STOCKOUT_RISK`.
- **Clone / persona.** VoltGrid (the CPO clone, with a swap view).
- **Effort.** ~2 h. It overlaps the existing EV story, so it's lower novelty.

### A12. BEST e-bus bunching with charge-aware headways

- **Problem and who suffers.** BEST route 111 riders report waits of 20–25 minutes
  ([FPJ, Aug 2026](https://www.freepressjournal.in/mumbai/mumbai-erratic-best-route-111-frequency-leaves-thousands-of-csmt-nariman-point-commuters-struggling)).
  More than 350,000 daily bus commuters are affected by service decline
  ([Down To Earth](https://www.downtoearth.org.in/amp/story/air/how-india-moves-mumbais-commuters-pay-the-price-for-a-car-centric-city)).
  Who suffers: commuters and the depot controller.
- **Signals reused.** GPS, EV SoC, congestion, and charger queues.
- **New event types.** `transit.headway` (state: per route, gap to the bus ahead and behind); `transit.hold_advice`
  (workflow); `transit.charge_window` (workflow).
- **Transform rule.** When the gap to the bus ahead is under 40 % of the scheduled headway (bunching), hold the
  follower at the next timing point for `(target − gap)/2`. Fit charging into the holds when the SoC trajectory says the
  bus will need it before the end of its duty.
- **Clone / persona.** A depot controller view.
- **Effort.** ~3 h. There is no open BEST GTFS (see Task B), so the network is synthetic. **Lowest priority.**

### Shared implementation notes for any adjacent pack

- Add each new input type to `contracts.INPUT_TYPES` and to `validate.RULES` with bounds (for example tide −3..+4 m,
  AQI 0..999, occupancy delta ∈ {−1, +1}). Otherwise stage B rejects it, which also makes a good dead-letter demo.
- Put the new logic in a **second transform** (see C2), keyed by `area` / `hotspot`. The A–F processor stays focused on
  trips. The second transform's outputs reuse `alerts` and `workflow` with distinct `event_type` values.
- Every new alert carries `components`, `reason_codes`, `parent_event_ids`, `config_version`, `rule_version`, and the
  `simulated` / `live` source flag that the UI already shows.

---

## Task B. Free, licensed live and open data

**Legend.** "Video value": ★★★ = visibly live and meaningful in the 5-minute video; ★★ = useful context; ★ = marginal.
"Verified today" = we called it from this machine on 28 Nov 2026.

### B1. Recommended (license fits, low risk)

| # | Source | License / terms | Attribution text | Key / limits | Feeds which feature | Video value |
|---|---|---|---|---|---|---|
| 1 | **Open-Meteo Marine API**: `sea_level_height_msl` (tides) | CC BY 4.0; free tier is for **non-commercial** use ([terms](https://open-meteo.com/en/terms)). A hackathon or educational open-source project qualifies. | "Weather data by Open-Meteo.com". Marine tides: "Copernicus Marine Service (Météo-France SMOC)" ([docs](https://open-meteo.com/en/docs/marine-weather-api)) | Keyless. 600/min, 5,000/h, 10,000/day, 300,000/month per IP. **Verified today:** Mumbai hourly tide +2.13 m to −1.21 m. | A1 flood risk (tide × rain); War-Room tide curve | ★★★ |
| 2 | **Open-Meteo forecast + air quality** (already used) | Same as above (CC BY 4.0). AQ data from CAMS. | "Weather data by Open-Meteo.com"; "Air quality: CAMS / Copernicus" | Same quota (shared) | A2 heat exposure, A3 air stage, range cone | ★★★ |
| 3 | **Open-Meteo Historical (ERA5 archive)** | CC BY 4.0 (ERA5 data: Copernicus) | "Weather data by Open-Meteo.com; ERA5 / Copernicus Climate Change Service" | Same quota | "Today vs the 30-year normal for 28 Nov" context on rain and heat; baseline for false-alert tests | ★★ |
| 4 | **OpenStreetMap via Overpass**: hospitals, `emergency=ambulance_station`, `amenity=fuel`, `amenity=parking`, `amenity=school`, `barrier=toll_booth` | ODbL 1.0 (share-alike on derived *databases*) | "© OpenStreetMap contributors" (with ODbL link) | Keyless. Guideline about 10,000 queries/day and under 1 GB/day ([Overpass docs](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html)). **Today the main instance returned "at capacity" (504).** Fetch once, commit a snapshot GeoJSON, and refresh at most daily. | A4 corridor (hospitals, ambulance stations), A10 school zones, A7 toll booths, fuel for non-EV fallbacks | ★★★ (real places on the map) |
| 5 | **OpenAQ v3** (ground stations, mostly CPCB in India) | Hosted API terms: attribution to **OpenAQ and to the original provider** is required. Don't build a product that duplicates OpenAQ ([terms](https://docs.openaq.org/about/terms)). | "Air quality data from OpenAQ (openaq.org); original source: CPCB" | Free key (one per person, keep it in `.env`). 60 req/min, 2,000 req/h ([limits](https://docs.openaq.org/using-the-api/rate-limits)) | A3: measured station AQI next to modelled CAMS AQI ("model vs station" honesty) | ★★ |
| 6 | **data.gov.in OGD API**: e.g. the CPCB "Real time Air Quality Index from various locations" resource | **GODL-India**: commercial and non-commercial use allowed, with attribution | "Published under Government Open Data License – India: https://data.gov.in/government-open-data-license-india", plus the dataset URL | Free API key after registration. The endpoint answered "Authorization field missing" without a key today, so it is reachable. Resource ID to confirm after login. | A3 with an official Indian government source; strong "India-relevant" signal for judges | ★★ (★★★ if the key arrives in time) |
| 7 | **USGS earthquake GeoJSON feeds** | Public domain (US Government work) | "Source: U.S. Geological Survey" (courtesy) | Keyless, no stated limit, poll at most every 5 min. Verified today. | Generic `hazard.external` context event in raw.context; rarely relevant for Mumbai (the Palghar swarm) | ★ |
| 8 | **GDACS** (cyclones, floods) | Free data via API. Copyright follows the EC legal notice. Alerts are model outputs, not for decisions without confirmation ([terms](https://gdacs.org/About/termofuse.aspx)). | "Source: GDACS (Global Disaster Alert and Coordination System), European Commission JRC" | Keyless GeoJSON event list | Arabian Sea cyclone watch → raises the A1 prior. The post-monsoon cyclone season runs Oct–Dec, so it's plausible in the video. | ★★ (seasonal) |
| 9 | **NASA FIRMS** (active fires, VIIRS/MODIS) | NASA open data, free; citation requested | "NASA FIRMS (firms.modaps.eosdis.nasa.gov)" | Free MAP_KEY (email sign-up). 5,000 transactions per 10 min ([MAP_KEY](https://firms.modaps.eosdis.nasa.gov/api/map_key/)) | Landfill or industrial fire smoke (for example Deonar) → visibility/air hazard cell | ★ |
| 10 | **Sun position, computed locally** with the `astral` Python library (Apache-2.0) instead of an API | No data license needed | — | No network | Dusk/night factor for safety (A10, driving risk), "night delivery" constraint | ★ |
| 11 | **Indian public holidays: a hand-made static JSON** from the Government of India holiday notification | Facts from a public notification; cite it | "Holidays per Government of India notification for 2026" | None | Demand and closure priors (A8), shift planning | ★ |
| 12 | **GDELT DOC 2.0** (already used) | Open use with citation | "GDELT Project" | Keyless | City news context | ★★ |
| 13 | **OSRM public demo** (already used) | ODbL data; light use only | "© OpenStreetMap contributors, OSRM" | Keyless, fair use, cache (already done) | Routes | ★★ |

### B2. Use only with care

| Source | Issue | Recommendation |
|---|---|---|
| **Open-Meteo Flood API (GloFAS river discharge)** | CC BY 4.0 (Copernicus EMS), but the model is about 5 km and built for large rivers. Mumbai's Mithi river is small, so readings are near-meaningless. | Skip for Mumbai. Tide plus rain (A1) is the right flood signal. |
| **Nominatim** (geocoding) | Usage policy: at most 1 req/s; 4 req/min for long-running or scheduled scripts; a real User-Agent; caching required. **No** autocomplete, grid or bulk geocoding, and no reselling. ODbL attribution ([policy](https://operations.osmfoundation.org/policies/nominatim/)). | Geocode only the fixed list of hotspot names once, at build time, and commit the result. Never call it from the stream. |
| **OpenChargeMap** | An API key is mandatory. User-contributed data is CC BY 4.0, but **imported records keep their provider's license, some of which are CC BY-NC-SA**. Each app must show per-record provider attribution ([terms](https://beta.openchargemap.org/about/terms)). | Optional. If used, filter to open-licensed records, show the per-record attribution, and keep OSM as the primary charger source. |
| **Delhi Open Transit Data (OTD)**: GTFS static + GTFS-realtime | Realtime **requires a user account**. The T&C (clause 6) require stating the use, intent, manner and time frame, and the DoT can refuse. Clause 7 forbids modification "or use of the Contents for any other purpose". Clause 22 allows free reproduction with prominent acknowledgement. Clause 8 forbids tracking or profiling individuals ([T&C PDF](https://otd.delhi.gov.in/terms)). It's also Delhi, not Mumbai. | **Not for the live video.** At most cite it as "a production deployment would consume OTD GTFS-RT under DoT terms". Don't fetch it without a registered, approved account. |
| **BMTC GTFS** | No official open license found. The community feed (Vonter/bmtc-gtfs) is "unofficial", and TUMI's copy lists "License not specified" ([TUMI](https://hub.tumidata.org/dataset/gtfs-bengaluru)). | **Avoid.** License unclear. |
| **OpenSky Network** (noted in platform-vision) | The terms limit use to non-profit research, with 400 anonymous credits per day. | Not needed for any feature. Drop it. |

### B3. Licenses that forbid or conflict with our use (flagged)

| Source | Why it conflicts |
|---|---|
| **TomTom Traffic / Routing** (free 2,500 non-tile requests per day, [pricing](https://developer.tomtom.com/pricing)) | The terms prohibit storing data beyond the caching period in the response headers, and prohibit building derivative databases ([T&C](https://developer.tomtom.com/terms-and-conditions); summary via [Geocodio](https://www.geocod.io/geocodio-vs-tomtom)). Putting TomTom flow data **into Kafka topics and our SQL projections is storage**. **Do not ingest it into the stream.** Display-only use is possible, but it adds nothing to the Condense story. |
| **HERE** (freemium) | Its evaluation and freemium terms likewise restrict caching or storing results and building databases from them (not re-verified today). Same conclusion as TomTom. |
| **IMD APIs** (nowcast, warnings) | Access needs a whitelisting request to IMD, and the terms are not published as an open license (not re-verified today). Can't be done before freeze. Cite only, and use Open-Meteo instead. |
| **Nager.Date** (public holidays) | Licensed openly, but **India is not supported** (checked `/AvailableCountries` today). |
| **WAQI / aqicn.org API** | Its terms forbid redistributing the data (from memory, not re-verified). Use OpenAQ or data.gov.in instead. |
| **API Ninjas bank holidays** | The free tier forbids commercial use. Not needed. |

### B4. Add to `docs/data.md` and a visible footer

`Weather, tides and air quality: Open-Meteo.com (CC BY 4.0; Copernicus CAMS/Marine/ERA5) · Map data © OpenStreetMap
contributors (ODbL) · Air quality stations: OpenAQ / CPCB · Government data under GODL-India (data.gov.in) ·
Earthquakes: USGS · Disaster alerts: GDACS / EC JRC · News: GDELT Project.`
Only list the sources that are actually wired in.

---

## Task C. Using Condense more visibly and wisely, within the limits

### What the Condense documentation actually lists (checked today)

- **Connectors** ([available connectors](https://docs.zeliot.in/connectors-in-condense/available-connectors)).
  - Input: Condense Edge, iTriangle and Teltonika telematics devices.
  - Output: **HTTPS**, Kinesis, SQS, Google Pub/Sub, Event Hub, MongoDB, MySQL, InfluxDB, Bigtable, BigQuery,
    Cassandra, MSSQL.
  - **Upcoming** ([page](https://docs.zeliot.in/connectors-in-condense/upcoming-connectors)): PostgreSQL, MQTT, Kafka
    and others under test; Slack, WhatsApp, MS Teams, Email and PowerBI planned.
- **Utilities.** The public docs do **not** list the no-code utilities. Third-party and vendor material describes
  "pre-built, no-code components to enrich, route and process streaming events", including a **Split** utility that
  branches a stream on conditions, and windowing (G2 profile, not readable today). Zeliot's blog describes drag-and-drop
  utilities for filtering, enrichment and validation, plus custom code in an AI-assisted IDE. The pipeline canvas draws
  connectors, transforms and utilities as blocks joined by live topic flows.
  **Action:** open the workspace's utility palette and record the exact names in ADR-012 (as `MASTER_PROMPT.md`
  already requires) before relying on any of them.

### C1. Connector plan: 5 of 10, each one visible on the canvas

| # | Block on the Condense canvas | Kind | Why it earns the slot |
|---|---|---|---|
| 1 | `fleetpulse-processor` (A–F) | Custom transform | The brain. Already deployed. |
| 2 | `pulse-city`: city and adjacent packs (A1 flood-tide, A3 air policy, A8 closures, A4 corridor) | Custom transform | A **second transform** reads `raw.context`, `raw.infra` and `state`, and writes `alerts` / `workflow`. The canvas then shows a multi-stage pipeline instead of one box, and it keeps the trip processor lean. |
| 3 | **Split utility** on `rejected` vs valid, or on `alerts` severity (critical → `workflow` `escalation.page`) | Prebuilt utility | It shows a no-code block doing real routing. The dead-letter story becomes a visible branch. |
| 4 | **HTTPS output connector**: `alerts` (city-safe subset) → the Ward War-Room clone's webhook | Prebuilt output connector (documented) | It proves Condense delivers to an external system without our backend in the path. The clone shows "received via Condense HTTPS connector" with the request headers. |
| 5 | (optional) **MySQL / MongoDB store connector** for `state` → an audit store, *or* an Alert utility | Prebuilt store connector | Durable history outside the 30-min retention, written by Condense rather than our projector. Only if a reachable free DB exists; otherwise skip. |

Stay at ≤ 5 and list them in the README connector table. A third transform (`pulse-exchange` for slot matching) only if
the time allows; it would be #6.

**How to split the transforms without new topics.** `pulse-city` reads `outliers_raw.context.v1`,
`outliers_raw.infra.v1` and `outliers_state.v1` (to know which trips cross which cells), and writes `flood.risk`,
`plan.policy_conflict`, `emergency.corridor` and similar to `outliers_alerts.v1` / `outliers_workflow.v1`.
`fleetpulse-processor` also reads `outliers_alerts.v1` for `flood.risk` and `plan.policy_conflict`, and applies them as
constraints. That is a transform-to-transform hop through an existing topic, and it's visible on the canvas as two
blocks connected by a topic line.

**Loop safety.** Each transform ignores the event types it produced itself (filter on `source`). Partner replies keep
going to `raw.ops`.

### C2. State without compaction (30-minute retention)

1. **Keep reference data in code.** Versioned in `reference.py` with `CONFIG_VERSION`, as today. It never depends on
   the topics.
2. **Snapshot events.** Every 5 minutes (well inside the 30-min retention), each transform emits
   `pipeline.snapshot` to `outliers_state.v1`, keyed `snapshot:<transform>`. The snapshot holds the compact working state
   (open trips, partner slots, hazards, the hysteresis timers, the dedupe set of event-id hashes from the last 10 min)
   and a `source_offsets` map (topic → partition → offset).
3. **Bootstrap on start.** Read `state.v1` backwards to the latest `pipeline.snapshot` for this transform, restore it,
   then **seek the input consumers to the `source_offsets` in the snapshot** (they're still retained, since the snapshot
   is under 5 min old) and replay. Event-id dedupe stops double alerts. This is the "Kill-Switch Proof"
   (IDEATION-2 #5) made concrete.
4. **Fallback if the snapshot has aged out** (the transform was down for more than 25 min): start from the earliest
   retained offsets, mark every trip `provisional` until 2 fresh windows have filled, and emit `pipeline.cold_start`
   (alerts). That is honest about the gap.
5. **Long history lives in the backend database** (projections + hash-chained ledger), or in a store connector (C1 #5).
   Never rely on Kafka for anything older than 30 minutes.
6. **Snapshot size.** Keep each one under about 200 KB (41 vans is tiny). Check the cluster's published message-size
   limit before going larger, and gzip the payload if needed.

### C3. Partition keys and ordering (2 partitions)

- Keep the current keys: `vehicle_id` on `raw.vehicle` / `raw.ops` / `state`, `entity_id` on `raw.infra`, `area` on
  `raw.context`. These give per-vehicle ordering, which is what the hysteresis and windows need.
- **Run each transform as a single instance (1 replica).** The cross-entity joins (bays, chargers, the handoff donor,
  the cascade) need the whole fleet's state. With 2 replicas, each would own one partition and see half the fleet.
  One instance with 2 partitions is correct and still easily fast enough (p95 ≈ 11 ms per event today).
- New keys: `hotspot_id` for `flood.risk`; `route_id` for transit; `consignment_id` for cold chain;
  `snapshot:<transform>` for snapshots; `rule:target` on `workflow` (as now). Keep keys low-cardinality and stable.
- Never put a person (child, rider name, phone) in a key or payload. Keys are visible to anyone who can read the
  broker.

### C4. Throttle numbers for a shared cluster

Current load at `FP_SIM_SPEED=4`: GPS every 5 s for 41 vans is 8.2 msg/s at 1×, so **about 33 msg/s at 4×**. Health
and EV every 30 s add about 11 msg/s at 4×. Context and infra are under 1 msg/s. **Total about 45 msg/s in, plus about
1:1 out**, at about 1 KB each: under 100 KB/s. That is fine, but it's the ceiling we should keep.

Recommended guard rails (put them in `.env` / config, not in code constants):

| Knob | Value | Why |
|---|---|---|
| Producer rate cap (token bucket in the generator) | **≤ 50 msg/s total, ≤ 100 KB/s** across all producers | Polite on a shared cluster, and still lively on screen |
| `FP_SIM_SPEED` for recording | 2–4. **Never above 4 on Kafka.** | The rate scales linearly with speed |
| GPS cadence for vans not in focus | 10 s (focus vans stay at 5 s) | Halves the biggest stream |
| `linger.ms` / batching | 50–100 ms; `compression.type=lz4` (or gzip if lz4 is unavailable) | Fewer requests, smaller bytes |
| `acks` | `all` plus idempotent producer | Correct, and cheap at this volume |
| Consumer `fetch.min.bytes` / `fetch.max.wait.ms` | 1 KB / 250 ms | Avoids busy polling by many clone groups |
| External API pollers (Open-Meteo, tides, AQ) | Tides every 60 min, weather every 10 min, AQ every 15 min, each **published once per change** into `raw.context` | Stays far inside free tiers, with no duplicate events |
| Reconnect | Exponential backoff 1 s → 30 s with jitter | Rules §7: "Plan for reconnects" |
| Long-running generator | Stop it when not recording | Fair use. Retention means nothing is lost that matters. |

### C5. Consumer groups: how many and how to name them

- Name every group with the prefix (the ACL requires it): `outliers_cg.<app>`. For example
  `outliers_cg.projector`, `outliers_cg.xray`, and `outliers_cg.clone.cpo` / `.dealer` / `.insurer` / `.shipper` /
  `.chat` / `.city` / `.eway`.
- **Reasonable total: 10–12 groups.** That's 1 projector + 1 X-Ray + 7 clones + 1–2 replay groups + ML scoring. Each
  group has 1 member, so there's no rebalancing churn. Run all clone consumers inside **one process** (a single
  "clone-hub" with 7 `KafkaConsumer` objects, each with its own `group.id`). That costs one deployment but still gives
  per-party lag in X-Ray.
- Each clone filters on `payload.party` within `workflow`. The Data Diet idea (IDEATION-2 #4) makes the payload
  itself party-specific.

### C6. A replay demo that only Kafka plus Condense can do

1. **Pause and catch up (decoupling).** Stop `outliers_cg.clone.insurer` → its lag grows in X-Ray while everything else
   continues → restart it → it drains from its committed offset, and its claim desk ends up identical. 15 s.
2. **Rewind one party.** Reset `outliers_cg.clone.city` to a timestamp 10 min earlier (`seek` by `offsets_for_times`
   from the clone's "Rewind 10 min" button, or `kafka-consumer-groups --reset-offsets --to-datetime` via the portal if
   it allows that). The War-Room replays the flood cell lifecycle at 4× speed. It works because each group owns its
   own offsets.
3. **Kill-switch on the transform** (C2): stop `fleetpulse-processor` in the Condense UI → restart it → it restores
   from the snapshot and replays from `source_offsets` → the checkpoint hashes match. Show this **in the Condense UI**
   (rule §10 requires the video to show the pipeline running).
4. **Say the limit honestly:** "Replay window = 30 minutes of retention; history beyond that is in our ledger."

### C7. Making Condense the visible hero (quick list)

- The transform emits `pipeline.metrics` (counts and p95 per stage) every 5 s into `state` (IDEATION #4.7). X-Ray
  reads them, so the numbers on screen come from Condense.
- Every derived event carries `source: "condense.<transform>"` and its `rule_version`. Show that string in the
  inspector.
- Spend 20–30 s of the video on the Condense canvas: 2 transforms + Split + HTTPS connector, topic lines, logs.
- The README connector table (≤ 5) and topic table (9 of 10) state "no new topics; N new event types".

---

## Sources (consulted 28 Nov 2026)

Condense: [docs overview](https://docs.zeliot.in/) · [available connectors](https://docs.zeliot.in/connectors-in-condense/available-connectors) ·
[upcoming connectors](https://docs.zeliot.in/connectors-in-condense/upcoming-connectors) · Configure 2026 Official Rules v1.1 (§7, §12, §16).
Data terms: [Open-Meteo terms](https://open-meteo.com/en/terms) · [Open-Meteo marine](https://open-meteo.com/en/docs/marine-weather-api) ·
[OpenAQ terms](https://docs.openaq.org/about/terms) · [OpenAQ limits](https://docs.openaq.org/using-the-api/rate-limits) ·
[NASA FIRMS MAP_KEY](https://firms.modaps.eosdis.nasa.gov/api/map_key/) · [Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) ·
[Overpass commons](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html) · [OpenChargeMap terms](https://beta.openchargemap.org/about/terms) ·
[Delhi OTD terms](https://otd.delhi.gov.in/terms) · [TUMI BMTC GTFS](https://hub.tumidata.org/dataset/gtfs-bengaluru) ·
[TomTom pricing](https://developer.tomtom.com/pricing) · [TomTom T&C](https://developer.tomtom.com/terms-and-conditions) ·
[GDACS terms](https://gdacs.org/About/termofuse.aspx) · [Sunrise-Sunset API](https://sunrise-sunset.org/api) ·
Nager.Date `/api/v3/AvailableCountries` (no IN).
Problem evidence: links inline in A1–A12.
