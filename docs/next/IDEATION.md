# FleetPulse v2: "One stream, a whole city"

> **Planning document.** Written during the build to decide what to make. Not everything here was built: see the README section *Built vs planned* for what actually runs.


Ideation for Configure 2026 (Condense × Bosch MPS). Written Sat 28 Nov, ~17:00 IST. **Submission closes Sun 29 Nov, 11:59 PM IST (~31 hours left).**

---

## 0. Where you actually stand (honest audit)

I read the repo (`~/condense`, 252 commits today), the rulebook v1.1, the concept brief and the engineering spec. I also opened the running app (localhost:5173) at desktop and phone sizes.

**What's already strong (keep it)**
- The core is far beyond a "simple pipeline". You have a deterministic A–F processor as a Condense custom transform, 9 topics, a closed action loop, ML as a second opinion, a copilot, an audit ledger, partner packets, 10 persona apps, a driver PWA and customer tracking.
- The landing page (3D night city, "Every delivery has a pulse", "Six alerts. Zero decisions.") is genuinely good. Don't touch it beyond small fixes.
- The docs are excellent: 11 ADRs and 21 feature explainers. Judges reading the repo will be impressed.

**What will cost you points (from the screenshots)**

| # | Problem seen | Why it hurts | Criterion hit |
|---|---|---|---|
| 1 | Header pill reads **"Kafka · local failover"** on every app | A judge reads it as "Condense isn't running". This is the 30% criterion. | Condense 30% |
| 2 | **/ops and /command maps are a black void.** Vans float on nothing; only a few route lines show. City and Energy do show a basemap. | Your hero screen looks empty and broken | Presentation, Completeness |
| 3 | **Map markers bleed over the side panels** (EV-31 and DV-15 pins sit on top of the drawer and the list) | Looks unpolished | Presentation |
| 4 | **/hub is a text list** of apps | The first screen after the 3D landing feels like a settings page. The energy drops. | Presentation |
| 5 | **/track overflows horizontally on mobile** ("Pick what suits you" cut off, tab strip runs off-screen) and the map is a grey box | The customer app is a key "multi-party" story | Completeness |
| 6 | /driver map area is blank above the sheet; no route or van visible | Same | Completeness |
| 7 | Insights has empty "Collecting live points…" cards | Dead tiles in a video look like bugs | Presentation |
| 8 | Everything is dense dark tables and bars. There's no "money shot" inside the product: nothing that shows **many parties reacting to one event** | No pitch means the video *is* the pitch. 25% (impact) and 15% (innovation) need a visible "whoa". | Impact, Innovation |
| 9 | The partner "clones" (OCPI, e-way bill, FNOL, dealer, yard, city) exist only as **HTTP endpoints with no UI** | Your biggest differentiator (one stream → whole ecosystem) is invisible | Impact, Innovation |

**The core strategic insight.** Judging is 30% Condense, 25% mobility impact, 20% completeness, 15% innovation and 10% presentation, and judges only see the **repo, the ≤5-min video and the write-up**. You don't need more backend features. You need to make three things **visible**:
1. Condense is really running and is the brain. Show the pipeline live, not a failover badge.
2. One event changes a whole city of stakeholders. This is your "Zerodha clone" idea, and it's the right instinct.
3. The product looks like a cinematic mission-control system, not an admin panel.

---

## 1. The big idea: "Sandbox City", a cloned mobility ecosystem that FleetPulse drives

In your Agent-X trading project you cloned Zerodha so your agent could act on a realistic broker. Do the same here, at city scale.

**Build a set of small, fully working clone apps of the companies that live around a delivery fleet.** Each clone:
- has its own UI and its own visual identity (light, branded, clearly a *different company*),
- is a **separate Kafka consumer group** reading FleetPulse output topics (this shows Kafka fan-out and replay, which is the essence of the Condense criterion),
- **writes its responses back as events into `raw.ops.v1`**, so they pass through the Condense transform again. Examples: the CPO confirms a slot, the insurer opens a claim, the dealer books a bay, the customer reschedules. That makes the loop closed and auditable.

> ⚠️ **Use fictional brands modelled on real categories, never real names or logos.** A clone of "Tata Power EZ Charge", "Acko" or "NIC e-way bill" with their branding is impersonation, and judges from Bosch/Zeliot will notice. Write "modelled on OCPI 2.2.1 CPO apps" in the README instead. Every clone carries a small `SANDBOX · synthetic` ribbon. This is also what rules §03-04 (sandbox only) and §14 (synthetic data) want.

### The clone roster (fictional names, pick 6–8)

| Clone app (fictional) | Modelled on (category, for README) | Reads (topic → event_type) | Writes back (raw.ops event_type) | Problem it solves | PS domain |
|---|---|---|---|---|---|
| **VoltGrid**: charge-point operator console + driver charging app | OCPI 2.2.1 CPO networks | `workflow` charge.reserve, `state` energy | `partner.cpo.slot_confirmed / rejected`, `charger.status` | EVs arrive below reserve; CPO no-shows and queues | EV battery & charging |
| **Charge Exchange**: a trading terminal for charging slots (your Zerodha skill) | Energy / slot marketplaces | `ml` arrival-SoC forecasts, `workflow` bids | `exchange.order`, `exchange.fill` | Peak-hour charger congestion; price discovery for slots | EV charging, logistics |
| **ShieldSure**: insurer claims desk | Motor insurer FNOL intake | `alerts` impact/crash, `state` evidence | `partner.insurer.claim_opened`, `fraud_score` | FNOL takes days; fraud checks are manual | Driver safety, connected vehicle |
| **ServiceBay**: OEM dealer workshop board | Dealer DMS / service scheduling | `alerts` health, `ml` time-to-failure | `partner.dealer.slot_booked`, `parts_reserved` | Breakdowns become planned service; warranty disputes | Vehicle health & predictive maintenance |
| **eWay Sandbox**: GST e-way bill Part-B desk | GST e-way bill workflow (generic) | `workflow` reassignment | `partner.eway.partb_updated` | Every van handoff legally needs a vehicle-number update | Logistics |
| **QuickKart Merchant**: shipper / e-commerce SLA console | Marketplace seller dashboards | `state` promises, evidence pack | `shipper.penalty_waived / disputed` | SLA penalty disputes; "where is my order" calls | Last-mile |
| **PulseChat**: customer messaging (chat-style, *not* WhatsApp-branded) | Conversational delivery updates | `state` ETA windows | `customer.reschedule`, `safe_drop` | WISMO calls; failed first attempts | Last-mile |
| **Ward War-Room**: municipal control room | City disaster / ward control rooms | `alerts` hazard (crowd-sensed floods, potholes), anonymised | `city.closure`, `city.ack` | Monsoon flooding is discovered late; the fleet is a free sensor network | Traffic & congestion, geofencing |
| **Lifeline 108**: ambulance dispatch | Emergency medical dispatch | `state` road speeds, `alerts` | `emergency.corridor_open / close` | Ambulances stuck in traffic; fleet vans can yield | Traffic, geofencing |
| **FleetFin**: lessor / financier risk desk | EV leasing / battery-as-a-service | `state` battery usage certificate | `lessor.risk_flag` | Battery residual value is a guess; lease pricing | EV battery |

Pick **6 to build properly** for the video: VoltGrid, Charge Exchange, ShieldSure, ServiceBay, PulseChat and Ward War-Room. Add Lifeline 108 if time allows. Use one shared clone template (`landing/src/clones/`) so each is about 150–250 lines.

---

## 2. The five signature experiences ("crazy + visual")

These are what the video is built around. Each one maps to a judging criterion.

### ⭐ S1. Ecosystem Theatre: `/theatre` (Innovation + Impact + Condense)
A full-screen 3×3 wall of **live clone screens** (each clone at its real route, scaled) arranged around a central **Kafka spine**. One big button, **"Trigger: EV-07 overheats on SEG-12"**, injects the scenario through the Scenario Lab, and the judge watches:
- the event particle flow from the van → `raw.vehicle` → **Condense** → `state`/`alerts`/`workflow` (animated SVG beams between tiles, coloured by topic),
- ServiceBay book a slot, VoltGrid reserve a charger, eWay Sandbox update Part-B, ShieldSure stand by, QuickKart's SLA clock pause and PulseChat message the customer, each tile flashing as its consumer group receives the record,
- a bottom **timeline ribbon** with real Kafka offsets and the end-to-end latency per party ("Insurer notified in 1.8 s").

**This 40-second shot is your pitch.** It visually answers "what problem, for whom, and why Condense".

### ⭐ S2. Pipeline X-Ray: `/xray` (Condense 30%)
A live, animated picture of **your actual Condense pipeline**: input topics → custom transform with stages A–F as glass panels → output topics → consumer groups (persona apps and clones).
- One particle per real event; rejected events turn red and drop into `rejected.v1`.
- Click a particle to see a split view: **raw JSON before → enriched state after**, with `parent_event_ids`, `config_version` and the stage timings.
- Live gauges: throughput/s per topic, consumer lag per group, p95 ingest→projection, and dead-letter rate.
- A header badge reading **"Condense workspace · `<env>` · transform `fleetpulse-processor` vX · RUNNING"**, sourced from real Kafka metadata. If you're genuinely in failover, it must say so honestly. But for the recorded demo you want it *really* on Condense.

### ⭐ S3. City Twin 3D: replace the black maps (Presentation + Completeness)
Use **deck.gl over MapLibre** (`@deck.gl/mapbox` or the `MapboxOverlay` interop) on the real dark basemap:
- `TripsLayer`: glowing comet trails for every van (mint = healthy, amber = at risk, red = critical),
- `H3HexagonLayer` (or `HexagonLayer`): extruded live risk heat. Pitch the camera at 45° and slowly orbit in demo mode,
- flood cells as pulsing translucent water polygons, chargers as **3D pillars whose height = queue length**, and the ambulance corridor as a moving light beam,
- a **"Rewind the city"** scrubber that replays the last 30 min from `event_log`, framed as Kafka replay by offset/consumer group (you already have counterfactual replay; this just makes it visual).

### ⭐ S4. Agent War Room: `/warroom` (Innovation)
Specialist AI agents negotiate a recovery live in a chat-style room: **Dispatch agent, Energy agent, Yard agent, Customer agent and Insurer agent**. Each message is a `workflow.v1` event with the evidence it cites (risk points, SoC, bay version). The war room ends with **one proposal card and an Approve button for the human.** Agents never act on their own, which matches your ADR-006 tiers.
- Use the existing Claude tool-runner, with the offline deterministic planner as the fallback (same as the copilot).
- Visually: avatars, typing indicators, "objection" moments ("Energy agent: EV-02 arrives at 9 % SoC, below the 10 % reserve; reject option #2").

### ⭐ S5. Charge Exchange: a trading terminal for charging slots (Innovation, plays to your Zerodha experience)
A Kite-style terminal (**original design, no Zerodha styling**): watchlist of stations, **order book / market depth**, a candlestick of the slot price per 15 min, and an order ticket.
- FleetPulse vans auto-place **bids** from the predicted arrival SoC and deadline slack. An urgent delivery bids higher, so priority becomes a price signal.
- **Matching happens inside a second Condense custom transform** (`pulse-exchange`), which gives you a 2-transform pipeline and a stronger Condense story. Fills go to `workflow` and VoltGrid shows the confirmed slot.
- Show the outcome metric: "evening peak queue −38 % vs first-come-first-served" (measured on the simulator, labelled as such).

---

## 2b. The researched problem graph: why these problems belong in ONE solution

The rule for adding a problem: **it must share FleetPulse's stream (GPS, CAN, EV, weather, roads, bays, chargers) AND it must either cause or be caused by a delivery disruption.** That gives a cascade judges can follow, instead of a feature zoo:

```
 Monsoon / congestion ──► late van ──► missed bay slot ──► SoC drops while waiting ──► charger queue
        │                     │                                                      │
        ▼                     ▼                                                      ▼
 city flood sensing    failed delivery / RTO ◄── customer not home        fast-charge stress → battery SoH
                              │                                                      │
 driver fatigue (long duty) ──┤                                                      ▼
                              ▼                                        breakdown → mobile service / dealer
 cargo / fuel theft, GPS spoofing ─► insurer claim             empty return trips → idle capacity wasted
```

| Linked problem | Real-world evidence (2025-26) | FleetPulse pack | Reuses |
|---|---|---|---|
| **Failed deliveries / RTO** | ~5% of last-mile deliveries fail at ~$17.78 each (ClickPost 2026); in India, RTOs cost sellers about double the forward shipping cost (iCarry) | **First-Attempt Guard**: predict a failed attempt (customer unreachable, window slipping, COD), then offer a reschedule or safe-drop *before* the van arrives | Promise engine, /track, PulseChat |
| **EV uptime, not range** | Field breakdowns and repair delays are proving the real test for commercial EV fleets (Battwheels); uptime is the defining challenge (Energetica, Jun 2026) | **Uptime Rescue**: breakdown predicted → dispatch a *mobile service van* clone (as an alternative to a tow) + hand off the cargo | Health ML, handoff options |
| **Battery degradation from fast charging** | Conventional packs under frequent fast charging can lose 25–30% by 75,000 km (EMO Energy, Mar 2026) | **Charge-Health Advisor**: the Charge Exchange prefers slow/cool slots when slack allows; the battery certificate tracks fast-charge ratio | Smart charging, battery certificate, FleetFin |
| **Driver fatigue / duty hours** | MoRTH-cited finding: 58.3% of commercial drivers experience fatigue or lack of sleep, and there is no real-time mechanism to assess it (Hitavada, Jun 2026) | **Duty-Hour Guard** (not a medical diagnosis): continuous driving minutes + night hours + harsh-event density → mandatory break suggestion; the recovery planner refuses options that exceed duty limits | Safety, fair-score, constraints |
| **Cargo theft, GPS spoofing, fuel theft** | Cargo theft is moving into the cyber era with GPS spoofing (Geotab, Mar 2026); ~8% of diesel filled in Indian trucks is reportedly stolen (Fleetx) | **Cargo Shield**: physics checks on GPS, door-open outside geofence, energy/fuel drop while stationary | Stage B/D, ShieldSure |
| **Underused trucks / empty miles** | An Indian truck covers 250–300 km/day vs 700–800 km in the US (KPMG, Jan 2026) | **Spare-Capacity Exchange**: vans returning empty bid for nearby pickups (same terminal as Charge Exchange, second "market") | Exchange transform |
| **Monsoon paralysis** | Mumbai's dabbawalas suspended service under a red alert as waterlogging crippled transport (FPJ) | **Monsoon Mode** (already part-built): fleet as flood sensor → Ward War-Room, reroute all packs | Hazard detection |

**One-line positioning for the README:** *"FleetPulse turns one Condense stream into decisions for every problem a delivery disruption touches: lateness, failed attempts, energy, battery life, breakdowns, fatigue, theft, idle capacity and the city itself."*

---

## 2c. Stakeholder problem atlas (round 2 research): the problems *the others* face

Each party around the delivery has its own pain that the **same stream** can fix. Every row becomes either a clone app or a new event type, so it's all one product.

| Stakeholder | Their real problem (evidence) | What FleetPulse does from the same stream | New pack / clone |
|---|---|---|---|
| **Charge-point operator & every EV fleet** | ~12,100 of 25,000 public chargers were non-functional at some point in Feb 2024, ~25% with frequent downtime (Exicom report via Business Standard); fleets want station-level uptime transparency, not network size (Autocar Pro, Aug 2026) | **Charger Truth Layer**: every van that arrives at a charger reports if it actually charged (session started? kW delivered vs rated?). Condense windows build a live **reliability score per station**, flag "ghost/dead chargers", and the energy planner and Exchange route only to proven-working ones | VoltGrid gets an "uptime SLA" tab; new `charger.observed` events |
| **108 / emergency services** | Only ~20% of accident victims reach care within the golden hour (HHR Journal); NHAI now requires a 10-min response within 10 km, with a ₹10,000 penalty (Swarajya, Aug 2026) | **Golden-Hour Crash Response**: an impact event (accel spike + airbag/CAN flag + sudden stop) → auto incident packet (location, severity, vehicle type, occupants unknown) → Lifeline clone dispatches → corridor opens → nearby fleet vans yield | Lifeline 108 clone + Green Corridor (already planned) |
| **Insurer** | The Supreme Court ordered state SITs to probe motor-accident claim fraud (Aug 2026); telematics is called the one claims evidence AI cannot fabricate (Ptolemus, Jul 2026); usage-based plans are rising (Zuno report 2026) | **Claim Truth + UBI**: FNOL with tamper-evident ledger-sealed telemetry, a consistency check (claimed location/time vs GPS trace), and a context-fair driving score → premium tier | ShieldSure: tabs FNOL · Fraud check · UBI pricing |
| **Financier / NBFC / lessor** | EV loans cost 5–14% more than comparable ICE loans because residual values are uncertain (Outlook Business); data is emerging as the new collateral (Autocar Pro, Aug 2026) | **Battery Passport**: live SoH trend, fast-charge ratio, deep-discharge count, thermal events → a residual-value band + lender risk flag; ledger-sealed | FleetFin clone; extends battery certificate |
| **Fleet owner (tyres & load)** | Tyre issues drive ~30% of unscheduled truck downtime (IFTRT via Wick); new tiered overload fees from 15 Apr 2026 using weigh-in-motion (Tribune/ANI) | **Tyre & Load Guard**: TPMS pressure/temperature drift → blowout-risk alert; load estimate (declared crates × weight vs payload limit, plus energy-per-km anomaly) → "overload risk" before dispatch | New `vehicle.tpms`, `load.manifest` event types; Fleet page tyre ring |
| **Pharma / food shipper (cold chain)** | Studies found vaccines exposed to freezing during transport across India's cold chain (IJPH) | **Cold-Chain Guardian**: reefer temp windows + ETA → stability-minutes countdown → reroute to cold store / priority handoff | ColdTrace clone (P2) |
| **Gig drivers / platform** | Heatwaves hit 40–45°C; unions sought binding cooling breaks (IFAT, Apr 2026); NDMA recommended breaks and suspending work in peak heat | **Heat & Air Welfare** (planned) + "cool-down stop" options inside the recovery planner | Driver app + Safety |
| **City / traffic police** | Monsoon gridlock; no fleet-level live signal | Crowd-sensed flood/pothole/blocked-junction feed (anonymised) | Ward War-Room (planned) |
| **End customer** | Reliability matters more than speed (Eye on the Last Mile 6.0 APAC, May 2026) | Honest windows + reschedule (built) + First-Attempt Guard (planned) | PulseChat |

**Highest leverage to add now:** *Charger Truth Layer* (cheap: one more window in Condense, and it makes the energy story credible) and *Golden-Hour Crash Response* (huge impact story; it reuses the Lifeline + corridor work). *Battery Passport* and *Tyre & Load Guard* are P2.

---

## 2d. Dashcam Vision + Drive Mode (safety while the vehicle is moving)

**Why.** MoRTH reported 1,997 crashes caused by phone use while driving in 2021, which claimed 1,040 lives; the figure rose to 1,132 deaths in 2022. AI dashcams are now mainstream in Indian fleets: one operator reported a 64% drop in distraction events and a >90% drop in phone use within six months of in-cab coaching (Netradyne / KR Group, Jun 2026). Rules are coming too: AEB from Oct 2027, then drowsiness, lane-departure and blind-spot systems from 2028 for commercial vehicles (drivebuddyAI, Jul 2026). Video evidence also **exonerates drivers** who were cut off or targeted by crash-for-cash scams (Telematics Wire).

**Design rules (important for a hackathon sandbox):**
- **Kafka carries labels, never video.** The (simulated) edge dashcam sends small `vehicle.vision` and `driver.attention` events (detections + confidence + a clip *pointer*). Video never goes through the shared cluster (message-size limits, fair use, privacy).
- **All synthetic.** The generator emits the detections; nothing is recorded from real roads or real people.
- **Privacy by design.** The driver-facing camera result is a *label only* (phone-in-hand, eyes-off-road seconds). No faces and no biometrics leave the "vehicle"; it's opt-in and shown to the driver first. Fleets act as data fiduciaries under India's data-privacy law, so we say so.
- **No raster images in the UI** (PRODUCT.md): show the dashcam moment as a **3D reconstruction** (three.js) built from the event data: road, our van, the other vehicle or pedestrian, bounding boxes, time-to-collision. That's more striking than a video clip, and honest.
- **Advisory only.** Warnings are audio/visual advice to the driver; nothing ever controls the vehicle.

**What Condense does with it (this is the clever part: vision events *fused* with CAN/GPS):**

| Vision / attention event | Fused with | Outcome | Who benefits |
|---|---|---|---|
| `cut_in` / `pedestrian` / `two_wheeler_swerve` | harsh-brake event within ±2 s | **"Justified brake"**: the harsh event is excused in the fair score, and evidence is attached | Driver (fairness), insurer |
| `forward_collision_risk` (TTC < 2 s) | speed, rain, following distance | Coaching moment + risk to stage E (fewer "speed-up" options for this driver) | Safety reviewer |
| `phone_in_hand` / `eyes_off_road > 2 s` while speed > 5 km/h | trip state | Drive Mode escalation (voice nudge) + a coaching card after the trip, never a live penalty | Driver, safety |
| `pothole` / `waterlogging` / `blocked_lane` from ≥ 2 vans in 10 min | segment speed collapse | City hazard cell → Ward War-Room + rerouting | City, all fleets |
| `impact` / near-miss | accel spike | Clip pointer ±10 s sealed in the ledger → FNOL + Golden-Hour chain | Insurer, emergency |
| `red_light` / `wrong_side_vehicle` (other vehicle) | location | Anonymised hotspot map for the city | Traffic police |

**Drive Mode (driver app) — the app itself must not become the distraction:**
- Auto-on above 5 km/h: the UI locks to one glanceable card (next turn, ETA countdown, the single most important alert), with large type and high contrast, and auto-night after sunset.
- Voice-first: TTS in EN/HI/MR for the next turn, hazards and handoff orders; voice commands ("report pothole", "running late", "call hub"); no typing while moving.
- Dispatcher messages, approvals and reports are **queued until the van stops**, except safety-critical audio (collision risk, flood ahead, ambulance corridor).
- After the trip: a "Safe moments" review card (positive scoring: brakes that were justified, following distance kept), not just violations.

---

## 3. New problems to solve: multi-problem, one stream

All of these reuse the same GPS / CAN / EV / weather / road streams, and each lights up a clone. Prioritised by **(impact × visual) ÷ build time**:

| Pri | Pack | Problem + user | Detected in Condense how | Visible where | Build est. |
|---|---|---|---|---|---|
| P1 | **Emergency Green Corridor** | Ambulances lose minutes in traffic (your platform-vision doc already cites Maharashtra response-time research). User: 108 dispatcher. | Ambulance ETA along the road graph; geofence the corridor 600 m ahead; **every FleetPulse van inside it gets a "yield / hold" advisory**; vans re-routed around it | Lifeline 108 clone, City Twin beam, driver app banner | 4–5 h |
| P1 | **Cargo Shield: GPS spoofing & theft guard** | Cargo theft and fake GPS (teleporting pings, impossible speeds, doors opened outside a geofence, unplanned night stops). User: security / fleet owner. | Stage B validate adds *physics checks* (implied speed > 150 km/h, jump > 2 km in 10 s); stage D correlates door-open + off-route + stop | Red "teleport" line on map, ShieldSure fraud score | 3 h |
| P1 | **Charge Exchange** (S5) | Charger congestion at the evening peak | Second transform | Exchange terminal, VoltGrid | 5–6 h |
| P1 | **First-Attempt Guard** (failed delivery / RTO) | Customer unreachable or window slipping → predicted failed attempt. User: dispatcher + customer. | Stage E adds `p_fail_attempt` from window slip + customer ack status + COD flag | /track + PulseChat "reschedule now?", Insights "RTOs avoided" | 2 h |
| P1 | **Duty-Hour Guard** (fatigue, not medical) | Drivers past safe continuous-driving limits. User: safety reviewer. | Stage D window: continuous driving minutes, night minutes, harsh-event density; Stage E rejects options that would exceed limits | Driver app break banner, Safety page duty ring, option card "rejected: duty limit" | 2 h |
| P2 | **Uptime Rescue** (EV breakdown) | Breakdown predicted on route. User: maintenance manager. | Health ML time-to-failure < trip remaining → options: mobile service van vs tow vs handoff | ServiceBay clone with a "mobile van" lane | 2 h |
| P2 | **Spare-Capacity Exchange** (empty miles) | Vans returning empty. User: dispatcher / shipper. | Exchange transform second market: capacity offers vs pickup requests | Exchange terminal tab | 2 h after Exchange |
| P2 | **Rider Heat & Air Welfare** | Gig and delivery drivers in heat and AQI exposure. User: fleet safety / welfare officer. Not a medical diagnosis. | Live Open-Meteo apparent temperature + AQI × minutes outside the cab → exposure budget; suggest a cool-down stop at the nearest charger or hub | Driver app nudge, Safety page heat ring | 2–3 h |
| P2 | **Cold-Chain Guardian** | Pharma/food vans: temperature drift + delay = spoiled stock. User: QA head. | Reefer temp windows + ETA → "stability minutes left" countdown; reroute to a cold store | Countdown ring on trip, new clone tile | 3 h |
| P2 | **Disruption Forecast (next 60 min)** | Dispatchers react rather than anticipate | Project risk forward from current speeds + rain forecast + bay queues | A forecast slider on City Twin ("show city at +30 min") | 3 h |
| P3 | **Green Delivery Wallet** | Scope-3 reporting + customer choice | GLEC per delivery (already built) → customer chooses a "green slot" in PulseChat | PulseChat, QuickKart | 2 h |
| P3 | **Kerb Marketplace** | Double-parking at loading zones | Existing atomic bay booking, re-skinned as a clone "KerbSpot" | Clone tile | 2 h |

**Coverage matrix for the README and slides.** After P1+P2 you cover **all 8 domains** the rulebook lists (§03): fleet tracking, vehicle health, geofencing & alerts, EV charging, driver behaviour & safety, logistics/last-mile, traffic & congestion, and connected-vehicle insights. Put this as a ✅ grid at the top of the README. Judges skim.

---

## 4. Condense: how to push the 30% to 5/5

1. **Fix the failover first.** Before recording, the whole demo must run with `FP_MODE=kafka` and the transform deployed in your Condense workspace. "Kafka · local failover" must never appear in the video. If it appears in the repo screenshots, label it as the resilience feature it is ("auto-failover when the shared cluster drops, rules §07").
2. **Two custom transforms instead of one.** Keep `fleetpulse-processor` (A–F). Add `pulse-city` (green corridor + cargo shield + exchange matching) or `pulse-exchange`. A multi-stage pipeline on the Condense canvas reads as "effective use".
3. **Use Condense prebuilt utilities** where they're natural (check what your workspace offers): an **Alert** utility on urgent states, a **Split/Filter** for `rejected`, and a **store / HTTP sink connector** that pushes `alerts` to a webhook the Ward War-Room clone listens to. Stay ≤ 10 connectors and list them in a table.
4. **Topic budget.** You're at 9 of 10 per the architecture doc. **Add no new topics.** Every new pack uses `event_type` inside the existing topics (`partner.*`, `exchange.*`, `emergency.*`, `security.*`). Write this in the README as a deliberate design choice.
5. **Consumer groups as a feature.** Each persona app and clone gets its own prefixed group (`outliers_clone-voltgrid-v1`, …). Show the group list with lag in X-Ray. Replay = resetting a group offset. Say this out loud in the video.
6. **Show the Condense UI in the video for 20–30 s**: the pipeline canvas, the transform running, its logs/metrics, and topic messages flowing. Rule §10: the video must show "your Condense pipeline running".
7. **Pipeline metrics as events.** The transform emits `pipeline.metrics` (counts per stage, p95 per stage) every 5 s into `state.v1`. X-Ray reads those, so the numbers come *from Condense*, not from the backend.

---

## 5. UI/UX upgrade plan (keep the landing, upgrade the apps)

**Direction:** "Mission control for a city", keeping your existing tokens (graphite #0b1118, mint #3ee6c1, amber #ffb020, red #ff5468, sky #6cb6ff). Field apps stay light. Clones each get their **own light brand palette** so the Theatre wall reads as "many different companies".

Fixes (must):
1. `/ops` and `/command` maps: use the same basemap style that already works on `/city` and `/energy`, then add the deck.gl layers. **No black void anywhere.**
2. Clip map markers to the map container (`overflow:hidden` on the map wrapper, markers inside the map canvas) and put the drawers above with a z-index stack.
3. `/track` mobile: no horizontal scroll at 375 px; the tab strip scrolls inside itself; the map gets tiles + a privacy-blurred area circle.
4. `/driver`: render the route + van + next stop in the top 60 %; the camera follows heading.
5. Insights: never show an empty card. Seed it from `event_log` history on load, and show a skeleton shimmer for at most 2 s.
6. Replace the `/hub` list with a **"City at a glance" launcher**: a large mini City Twin on the left and persona tiles on the right, each with a *live* micro-visual (sparkline, mini-map, count ticker), plus a new row **"The ecosystem (clones)"** and **"Experiences": Theatre · X-Ray · War Room · Exchange**.

Wow layer (should):
- **Command palette (⌘K)** to jump to any trip, van, clone or experience. Judges love it in videos.
- **Cinematic demo mode** (`?demo=1`): auto camera flights, auto-select DL-17, captions at the bottom ("Condense just recomputed risk: +18 pts, deadline pressure"). Record the video from this mode so it's reproducible.
- Number tickers that roll and bars that animate to new values (framer-motion is already installed).
- Sound is optional, off by default: a soft tick on an alert and a chime on Approve.

Don't:
- add photographs to the product UI (your PRODUCT.md forbids it, and that's right),
- add glows everywhere. Keep the restrained direction and spend motion on the Theatre and Twin.

---

## 6. 31-hour execution plan

Sat 17:00 → Sun 23:59 IST. Freeze features at **Sun 17:00**. Record at **Sun 18:00–20:00**. Submit by **Sun 22:00** (the form timestamp counts and the last hour will be congested).

| Block | Workstream A (pipeline/backend) | Workstream B (frontend/visual) | Workstream C (clones + story) |
|---|---|---|---|
| Sat 17–21 | Get the Condense deployment green with `FP_MODE=kafka`; pipeline.metrics events | Fix the black maps, marker overflow, /track and /driver | Clone template + VoltGrid + PulseChat |
| Sat 21–Sun 02 | `pulse-city` transform: green corridor + cargo shield | deck.gl City Twin layers | ServiceBay, ShieldSure, Ward War-Room |
| Sun 02–08 | Sleep in shifts. Exchange matcher | Pipeline X-Ray | Ecosystem Theatre wiring |
| Sun 08–13 | Exchange → VoltGrid fills; heat welfare | Charge Exchange terminal UI | Agent War Room |
| Sun 13–17 | Tests, README, architecture diagram v2 | Hub launcher, ⌘K, demo mode | Coverage matrix, write-up |
| Sun 17–22 | **Freeze → record → edit video → PPT → public repo check → submit** | | |

If you fall behind, cut in this order: War Room → Exchange → heat/cold-chain. **Never cut**: real Condense run, map fixes, Theatre, X-Ray.

---

## 7. The ≤5-minute video script (no pitch, so the video *is* the pitch)

| Time | Shot | What's said / captioned |
|---|---|---|
| 0:00–0:20 | Landing hero flythrough | "Mumbai, 10:01. 41 delivery vans. Six systems shouting six alerts. Nobody knows which delivery will break." |
| 0:20–0:50 | **Condense UI**: pipeline canvas, transform running, topics flowing | "Every signal flows through one Condense pipeline: GPS, CAN, battery, weather, bays, chargers." |
| 0:50–1:30 | **Pipeline X-Ray**: click a particle, raw → enriched | "Inside Condense: validate, enrich, window, score, route. Bad data goes to the dead-letter topic." |
| 1:30–2:30 | Dispatch on City Twin: DL-17 turns red → why → options → **Approve** | "One explainable risk per delivery: points per cause. A human approves a feasible fix." |
| 2:30–3:30 | **Ecosystem Theatre**: trigger, then 8 clones react | "One stream, a whole city: the charger, the dealer, the insurer, tax, the shipper, the customer. Each is its own Kafka consumer group." |
| 3:30–4:10 | Green corridor + Cargo Shield + Exchange (quick cuts) | "The same stream solves more mobility problems." |
| 4:10–4:40 | War Room or driver/customer phones side by side | "Agents propose, humans decide." |
| 4:40–5:00 | Coverage matrix + metrics + honesty line | "All data synthetic; partners are sandbox clones. Built in 48 h on Condense." |

Say which parts are simulated (rule §10). Show real numbers, labelled "measured on the simulator".

---

## 8. Rule-safety checklist (don't lose on technicalities)
- [ ] Repo **public** before submitting; check it in a private window. Submit the **full commit SHA**.
- [ ] `.env` is git-ignored, and you're sure no Kafka password ever got into history (`git log -p | grep -i password`). If one did, rotate it and tell organisers (§10, §14).
- [ ] ≤ 10 connectors deployed; table in README.
- [ ] Architecture diagram updated (sources → Kafka → Condense transforms → outputs → apps/clones → external services). Required item #04.
- [ ] Clones use fictional names; README says "modelled on <category>", and `SANDBOX` is visible in each clone.
- [ ] Frontend reuse + AI tools disclosed (already done; add the new work to `docs/ai-disclosure.md`).
- [ ] Generator throttled; no load tests on the shared cluster (§07 fair use).
- [ ] Video ≤ 5:00 on a link judges can open; README has a "Reproduce the demo" section.
