# FleetPulse — the complete explainer

Plain-language guide to **what the hackathon asks**, **what problem we chose**, **how we solve it**, and
**what every feature does**. Read this first if you are new to the project.

---

## 1. What the hackathon (problem statement) asks

**Configure 2026** is a 48-hour online hackathon by **Zeliot** (makers of **Condense**, a real-time streaming
platform built on managed Kafka) and **Bosch Mobility Platforms & Solutions**.

The challenge, in one line: **build a real-time data pipeline and application that solves a real mobility
problem, with Condense as the streaming backbone.**

Every project must:

| Requirement | What it means for us |
|---|---|
| **Run its pipeline on Condense** | Ingestion, processing, transformation and routing must happen inside a Condense workspace (Kafka topics with our team prefix, a deployed transform). Frontend/AI can live anywhere. |
| **Solve a mobility problem for a defined user** | A clear user with a clear decision. Ours: the **delivery dispatcher**. |
| **Show real-time behaviour** | New events must visibly change the output. Batch-only solutions don't qualify. |
| **Stay in a sandbox** | Synthetic or licensed data only; never control real vehicles or infrastructure. |

Rules that shape our design: ≤ **10 connectors** per workspace (more can disqualify), every Kafka resource uses
the **team prefix**, backend/pipeline built **only during the window**, reused frontend must be **disclosed**,
the repo must be public with an MIT/Apache licence, and a ≤ 5-minute demo video plus README and architecture diagram.

**Judging:** Effective use of Condense **30 %** · Mobility relevance & impact **25 %** · Technical completeness **20 %**
· Innovation **15 %** · Presentation & clarity **10 %**.

---

## 2. The problem we chose

> **Urban delivery dispatchers cannot reliably anticipate and resolve delivery disruption because vehicle
> condition, movement, road conditions, delivery commitments, loading-space availability and EV energy are
> observed separately.**

A dispatcher today sees six separate alerts — *GPS slow*, *engine hot*, *bay occupied*, *battery low*, *road
congested*, *harsh braking* — but none of them answers the only question that matters:

**"Which delivery is going to miss its promise, why, and what can I still do about it?"**

These problems are **linked**: congestion delays the van → it reaches the loading bay later → the bay is now
occupied → waiting eats the remaining slack → the extra time and detours drain the battery below a safe reserve
→ the obvious backup van turns out to be overheating. Separate alerts can't rank that chain.

**Canonical case (used everywhere in the app):** delivery **DL-17** on electric van **EV-07** is promised for
**10:40**. At 10:00 it looks fine (ETA 10:30). Then the road slows, bay Z-1 fills, the battery would arrive at
9.4 % (below the 10 % reserve), EV-07's battery heats up and backup van V-03 is overheating. The best feasible
fix is a **handoff to EV-02**, which arrives on time.

---

## 3. Our solution in one picture

```
Synthetic sensors ─► Kafka raw topics ─► CONDENSE transform (stages A–F) ─► Kafka output topics ─► FleetPulse app
 GPS · CAN · EV       raw.vehicle         A ingest   B validate             state · alerts ·        control room · automation ·
 plans · bays ·       raw.ops             C enrich   D correlate            rejected                partners · ledger · AI
 chargers · rain      raw.infra           E risk     F route                                         │
        ▲                                                                                            │
        └──────────────── dispatcher / customer / driver decisions come back as new events ◄─────────┘
```

* **The pipeline (the Condense part)** joins all signals per trip, computes an ETA, energy at arrival and a
  six-factor **risk score**, checks hard constraints and ranks **feasible recovery options**.
* **The app** shows it live, lets a human decide, automates safe actions, and turns the same evidence into
  documents for every company around the delivery.
* **Decisions loop back** into the stream as events, so the pipeline recomputes everything.

Status: the processor is written as a Condense custom transform and runs **in-process locally today**
(`FP_MODE=local`). Deploying it into the Condense workspace is the remaining step (credentials pending).

---

## 4. The core engine (solution concept, implemented exactly)

| Piece | What it does | Plain example |
|---|---|---|
| **Validation (stage B)** | Rejects bad data (SoC 140 %, latitude 123, bay "occupied 3 of 1") into a dead-letter stream with a reason. Missing data is *unknown*, never zero. | A broken sensor can't fake a healthy van. |
| **Correlation (stage D)** | Joins GPS, health, EV, road, bay and charger events to the right trip using time windows. | Road SEG-12 slowing affects DL-17 because its route uses SEG-12. |
| **ETA** | Travel (slowed by congestion) + bay wait + service + any handoff/charging. | 25 + 12 + 5 → 10:52 instead of 10:30. |
| **Risk score R** | `R = 100 × (0.35·Deadline + 0.20·Health + 0.15·Energy + 0.10·Congestion + 0.10·Loading + 0.10·Safety)` — a **review priority**, not a probability. Each part stays visible. | The concept's worked example gives exactly 55.4 (tested). |
| **Hard constraints** | Options that break energy reserve, use an unhealthy/busy van, a too-small bay or stale data are **rejected with the reason**. | "Wait" is rejected: arrives at 9.4 % < 10 %. |
| **Ranked options** | Feasible options sorted by lateness, then extra km and waiting; expire after 60 s. | #1 Handoff to EV-02 → on time. |
| **Alert lifecycle** | Opens after 30 s of sustained risk (critical faults immediately), resolves after 60 s clearly below — no flapping. | One case per incident, not 40 alerts. |
| **Idempotency** | Duplicate events and retried commands have no effect; every replay gets its own run ID. | Kafka's at-least-once delivery can't create duplicate cases. |

---

## 5. Every feature, explained

### A. Seeing and deciding (dispatcher)
| Feature | What it does |
|---|---|
| **3D landing page** | Story of the problem and solution: a scroll-driven 3D night city, signals fusing into one decision, the pipeline, an interactive risk formula, the DL-17 case minute by minute, and a portal into the app. |
| **Control room (live dock)** | Live clock, event counters, risk board of all deliveries, the stream of raw events, and for the selected trip: ETA, reasons, the six risk bars, ranked options with why others failed, and one-click decisions. |
| **"Why it changed"** | Every risk movement explained in a sentence with points per factor: "R 28 → 50 (+22); deadline +14 pts, bay wait +8 pts; ETA +12 min; triggered by zone.status." |
| **Dispatcher action loop** | Accepting an option becomes an event that flows back through the pipeline; stale evidence → refused (409), impossible option → refused (422). |
| **Counterfactual "what-if"** | Replays the identical scenario with a different decision or decision time: waiting = +15.8 min late; acting at 10:05 = on time; acting at 10:01 = still late (the bay filled later). |
| **Lineage** | Shows exactly which raw events produced the current state — one input traced through the pipeline. |

### B. Automation — what runs alone vs what needs a human
| Tier | Rule | Examples |
|---|---|---|
| **Automatic** | Internal, reversible, no money or legal effect | Quarantine bad data, mark stale feeds, seal the evidence pack, pull unhealthy vans from the backup pool, draft a dealer slot, send an anonymised city flood alert |
| **Automatic with undo** | Reversible but reaches outside — runs after a countdown unless cancelled | Customer delay message, bay soft-hold, charger soft-hold |
| **Needs a human** | Changes who does the work, legal filing or money | Reassign a delivery, e-way bill filing, insurance claim, penalty claim, take a van out of service |
| **Never** | Out of scope by design | Any command to a vehicle |

Automatic actions **escalate to a human** when data is stale, confidence is low, the trip is urgent or the
delay is large. Pending approvals **expire** when the trip recovers. Everything is visible in the
**Automation Center** with countdowns and Approve / Reject / Undo.

### C. Value for every company around the delivery
| For | Feature | Work it removes |
|---|---|---|
| Shipper ↔ carrier | **SLA evidence pack** — delay minutes split into road (external), consignee bay, carrier; cited events; SHA-256 seal | Penalty arguments by phone and screenshots |
| Insurer | **FNOL packet** — harsh event, speed trace, consistency checks | Claim intake and adjuster visits |
| OEM / dealer | **Warranty pre-assessment** + dealer slot | Misuse-vs-defect investigations |
| Shipper ESG | **Carbon ledger** (GLEC-style) | Spreadsheet emissions reporting |
| GST / transporter | **E-way bill Part-B update** after a vehicle swap | Manual portal edits |
| Charge-point operator | **Charger slot request** (OCPI-style) | Phone calls about queues |
| City | **Waterlogging feed** (anonymised) | Late flood reports |
| Lessor / financier | **Battery usage certificate** (grade A–E) | Manual battery audits |
| Driver | **Fair-score** (discounts congestion, rain, others braking) | Being blamed for the city |
| End customer | **Tracking page** + reschedule; delay message in EN/HI/MR | "Where is my order?" calls, failed deliveries |

### D. Unique "edge" features
| Feature | What it does |
|---|---|
| **Fleet as a flood sensor** | When ≥3 vans crawl through a known monsoon hotspot (rain raises confidence), FleetPulse opens a waterlogging hazard, reroutes trips and alerts the city. |
| **Scenario Lab** | Inject disruptions live by button or plain English ("flooding near Sion", "close SEG-12"). They enter as normal sensor events. |
| **Customer tracking page** | Signed link (no personal data). Honest ETA window. Picking a later slot changes the promise *inside the pipeline* → DL-17 goes from late to on time and the unneeded reassignment expires itself. |
| **Driver app (installable)** | Assignment, battery, hazards, handoff orders; one-tap reports (road blocked, bay full, flooding, vehicle issue) feed the stream. |
| **Promise engine** | Before accepting an order, quotes a delivery window the fleet can keep, using real road times and live congestion; the window width comes from measured model error. |
| **Smart charging** | Overnight plan avoiding the 18–22 h peak: ₹376 vs ₹452 for four vans (−16.7 %), all ready for the morning shift. |
| **Bay booking** | Atomic holds: five dispatchers racing for one slot → exactly one wins, the rest get alternatives. |
| **Predictive maintenance** | Trend fitting → "V-03 hits critical in ~1.4 min → pull now". |
| **Festival surge twin** | Monte-Carlo of 1.5×–2× demand → how many vans keep ≥95 % on time. |
| **Live demo & simulation** | One button plays an 11-step narrated story using live numbers; **Live pipeline** animates every real event through the topology. |

### E. AI and ML (and where each is used)
| Type | What | Result |
|---|---|---|
| **Rules (explainable)** | Risk score, constraints, ranking | Matches the solution concept's numbers |
| **ML** | Gradient-boosted ETA correction | ETA error 4.36 → **3.42 min** on 600 unseen scenarios |
| **Deep learning** | Neural network (MLP) predicting late delivery | F1 **0.88**, AUC **0.96** |
| **Unsupervised ML** | IsolationForest health anomalies | Flags V-03 (0.75) and hot EV-07; normal = 0.0 |
| **Pre-trained model** | `bge-small` sentence embeddings for search | 7/7 paraphrased questions find the right SOP |
| **RAG / agentic RAG** | Copilot retrieves playbook sections as a tool it chooses | Cited answers |
| **Agentic AI + SQL** | Claude tool-runner copilot with 8 read-only tools (SQL, trip state, what-if, evidence, health, chargers) | Explains, never acts; offline planner without a key |
| **Ablation** | GPS/deadline-only vs fused signals | ETA error 12.4 vs 4.4 min — **fusing streams is the point** |

### F. Trust, quality and integrations
| Feature | What it does |
|---|---|
| **Audit ledger** | Hash chain of every decision; editing any record breaks verification (tested). |
| **SLO & data quality** | Event→projection p95 ≈ 11 ms vs 3 s target; reject/duplicate rates; fresh/late/stale feeds. |
| **Shift handover report** | Auto-generated Markdown briefing for the next dispatcher. |
| **Real services** | Live weather (Open-Meteo), real road routing (OSRM), real public chargers (OpenStreetMap). |
| **Partner clones** | Working APIs modelled on OCPI, NIC e-way bill, insurer FNOL, dealer booking, messaging, yard, city — called over real HTTP; swap to a real provider by changing a URL. |
| **Open exports** | GeoJSON (maps), ICS (calendars), Prometheus (Grafana), Slack/Discord webhooks. |

---

## 6. How a single event travels (end to end)

1. A synthetic road probe says SEG-12 is at 14 km/h → topic `raw.infra.v1`.
2. Stage B validates it; stage D links it to TR-09; stage E recomputes ETA (+10 min) and R; stage F publishes
   `trip.state` with the event as a parent.
3. The backend stores it, explains the change ("congestion +6 pts"), pushes it over WebSocket.
4. The automation engine sees high risk: seals evidence, soft-holds a bay (undo window), queues the
   reassignment for a human, notifies the customer after 60 s.
5. The dispatcher approves → `action.review` event → pipeline recomputes → DL-17 on EV-02, on time → e-way bill
   update queued → every step written to the hash-chained ledger.

---

## 7. Honest limits

- Planned but **not built**: Charge Exchange, Agent War Room, crash response + ambulance clone, green corridor, dashcam vision, First-Attempt Guard, Battery Passport, Tyre & Load Guard, cold chain (see README *Built vs planned*).

* All data is synthetic; partner systems are sandbox clones; tariffs and emission factors are illustrative.
* Model metrics describe our simulator, not real-world performance.
* The Condense workspace deployment is the remaining step; until then the same processor code runs in-process.
* The copilot uses Claude only when an API key is configured; otherwise a deterministic planner answers.

## 8. Where to look next
[Feature explainers](features/README.md) · [Decisions (ADRs)](decisions/README.md) · [API](api.md) ·
[Data & licenses](data.md) · [Testing](testing.md) · [Build log](build-log.md)

## v2 in plain language: one stream, a whole city

**Problem.** A late delivery is never only the dispatcher's problem. The charging company should hold a port, the
workshop should book the van before it breaks, the insurer needs the evidence, the shop wants to know whose fault the
delay was, the customer wants an honest window, and the city wants to know where the road is flooding. Each of
them usually finds out late, by phone.

**What we added.**
- **Condense decides who hears what.** For every trip state, the transform also works out which partner needs to
  know, and sends just that to them.
- **Seven pretend companies** (VoltGrid, ServiceBay, ShieldSure, QuickKart, PulseChat, Ward War-Room, eWay) each read
  the stream on their own. When they answer (a slot confirmed, a road closed, a safe-drop), the answer goes back through
  Condense and the delivery plan changes within seconds.
- **You can watch it happen.** The Theatre shows every company reacting to one incident with measured delays. X-Ray
  shows every record moving through the pipeline. The hub's glowing core gets brighter as the transform gets busier.
- **The map became a 3D city:** van trails, risk "skyline", chargers as columns, OpenStreetMap buildings lit by the
  real sun position, and a camera that flies to the delivery you pick.
- **It stays honest.** A pill in the header says whether the decision came from Condense right now, and if not, why.
