# FleetPulse v2 · Ideation round 2: features that make Condense the hero

> **Planning document.** Written during the build to decide what to make. Not everything here was built: see the README section *Built vs planned* for what actually runs.


Written Sat 28 Nov 2026, ~17:15 IST. Feature freeze is **Sun 17:00 IST** (~24 h). Submission closes Sun 23:59 IST.

This file adds ideas on top of `IDEATION.md` and `MASTER_PROMPT.md`. It does not repeat Theatre, X-Ray, City Twin,
the clones, Exchange, War Room, `pulse-city` packs (Green Corridor, Cargo Shield, Duty-Hour, Heat), Charger Truth,
crash response, dashcam, First-Attempt Guard, battery passport, tyre/load or cold chain.

**What all of these ideas share:** each one shows something only a stateful stream processor can do: event-time
windows, cross-entity joins, replay, versioned rules, in-flight redaction, or saga timeouts. The video can then say
*"this happens inside Condense"* and show it. That is the 30 % criterion.

### Rules every idea follows (from MASTER_PROMPT Part A)

- Detection, scoring, matching and redaction happen in `condense/` (the `fleetpulse-processor` or `pulse-city`
  transform). The backend only projects the results, records commands, and (for #1) turns plain English into a
  rule that is then checked against a schema.
- **No new topics.** Every idea adds `event_type` values inside the existing 9 topics. New *input* types must also be
  added to `contracts.INPUT_TYPES` and `validate.RULES`, otherwise stage B rejects them.
- Synthetic data, fictional brands, no photos, "simulated" labels, and a human approves anything consequential
  (rule promotion, schema mapping, sharing policy, consolidation).

---

## 1. Ranked ideas

| # | Name | Problem it solves + who | Condense role / event types (topic) | UI surface | Demo moment in the video | Effort | Criterion it moves |
|---|---|---|---|---|---|---|---|
| 1 | **Rule Studio: say it, shadow it, ship it** | Ops managers can't add a business rule ("warn me when an EV under 20 % is >5 km from any charger after 18:00") without a code release. Who: fleet/ops manager. | Backend turns plain English into a small JSON rule (Claude, with an offline template picker as fallback) → `rule.proposed` (raw.ops). The **transform evaluates the rule on every trip recompute**: in shadow mode first (`rule.shadow_report`, state), then live after approval (`rule.activated` raw.ops → `rule.match`, alerts). It backtests on a ring buffer of the last 300 trip states. | `/xray` "Rules" tab (or a drawer in `/command`): rule card, shadow counter, "would have fired" sparkline, **Promote** button | Type a sentence → a rule chip appears → "Shadow: would have fired 3× in the last 10 min (EV-12, EV-31, EV-07)" → Approve → the next match pops in the inbox with the cited event IDs. ~25 s. | 3 h | Condense 30 %, Innovation |
| 2 | **Domino View: second-order delay forecast** | Fixing one late delivery quietly breaks others: the backup van's own drops, the next trips on the same van, the bay queue. Who: dispatcher. | Stage E joins across trips: for each candidate option, propagate the delay to dependent trips (the same vehicle's later trips, the handoff donor's trips, trips queued for the same bay) → `cascade_cost_min` on each candidate + a `CASCADE_COST` reason code; `cascade.forecast` (state) per root trip. | Ripple rings on the map out from DL-17; option cards gain a "+4 min on DL-31 (still on time)" chip; a blast-radius counter | DL-17 turns red. Ripples reach 3 other deliveries. Hovering "charge stop" shows 2 more of them going late; hovering "EV-02 handoff" shows 1 at +4 min, still on time. The judge *sees why* the ranking is what it is. | 2.5–3 h | Mobility impact, Innovation |
| 3 | **Schema-Drift Quarantine + replay** | A vehicle maker ships firmware that renames fields or changes units (`soc` 0–1, °F). Telemetry silently goes to the dead-letter topic and trips go provisional. Who: data/platform engineer, fleet ops. | Stage B groups rejects by drift signature (source × event_type × field set). ≥5 rejects in 60 s → `pipeline.schema_drift` (alerts) with a proposed mapping found from field names and value ranges. Rejected events are held in quarantine (bounded, in the transform). On `pipeline.mapping_approved` (raw.ops) the adapter is applied in stage B, the quarantine is **replayed in event-time order**, and `pipeline.replayed` goes to state. | X-Ray: red particles pile into `rejected`. Drift card shows a before/after field diff and **Approve mapping**. | Scenario Lab button "Firmware 2.1 rolls out to EV-1x" → rejected rate jumps to 30 % → the card proposes `soc×100 → soc_pct`, `(°F−32)/1.8 → battery_temp_c` → Approve → 46 quarantined events flow back green, and EV-12's risk updates "from replayed data". ~30 s. | 2.5 h | Condense 30 %, Completeness |
| 4 | **Data Diet: each party sees only its share** | One stream feeds the insurer, the city, the customer and the vehicle maker, but each should see only what it needs (data minimisation in the spirit of India's DPDP Act 2023). Today partner packets are built in the backend. Who: privacy/compliance lead, every partner. | The transform applies a versioned `SHARE_POLICY` (party → allowed fields + transforms: round coordinates to about 110 m, hash driver IDs with a per-run salt, drop the speed trace unless there is an incident, delay the city feed by 5 min) → `share.<party>` events (workflow), each listing its `redactions[]`. Clones consume their share events only. | A `/share` matrix (or X-Ray tab): one source event in the left column, one column per party, redacted fields shown struck through with the rule that removed them | Click one EV-07 GPS + health event. Four columns light up: the insurer gets the speed trace (incident open), the city gets a coarse cell with no vehicle ID, the customer gets the ETA window only, the vehicle maker gets the DTC and duty cycle with no location. "Redaction happens *in the stream*, before any partner can read it." ~20 s. | 2 h | Condense 30 %, Impact, Presentation |
| 5 | **Kill-Switch Proof: crash the transform, get identical decisions** | Judges (and fleets) need to trust that a stream brain survives failure without double-firing or forgetting. Who: platform owner, auditor. | Every 50 processed events the transform emits a `pipeline.checkpoint` (state) containing a sha256 over the *canonical decisions*: per trip version, score, choice and reason codes, but no UUIDs or wall-clock time. After a restart the transform rebuilds from the earliest offset (within the 30-min retention) with event-id dedupe and emits matching checkpoints. | A "Determinism" strip in X-Ray: a row of checkpoint hashes from before the crash and from after it, ticked green when they match | Live in the **Condense UI**: stop the transform mid-run → the pill turns honest amber ("transform restarting") → start it → the checkpoint row fills back up, every hash ✓, "0 duplicate alerts, 0 lost decisions". This also makes the Condense-UI shot required by rule §10 more interesting. | 2 h | Condense 30 %, Completeness |
| 6 | **Signal Shadow: dead zones and late data** | Vans lose signal under flyovers, in basements and in tunnels, then flush a burst of buffered GPS. Naive systems teleport the van and raise false "stopped" alerts. Who: dispatcher, driver. | When pings stop for more than 20 s while speed was above 0, stage D marks the vehicle `position_estimated` (dead reckoning along the route at its last speed) and emits `vehicle.signal_lost` (state). When late events arrive (event_time older than the watermark), the transform re-orders them, revises the trip (`revised_by_late_data=true`) and emits `vehicle.signal_restored` with `late_events` and `max_lateness_s`. | The van icon becomes a hollow dashed ghost moving along the route with "estimated". When data returns, the trail snaps to the real path and a "revised" badge shows on the risk. | EV-31 enters the synthetic "Sion flyover underpass" → the ghost glides on → 40 s later 9 buffered pings land → the trail redraws and the risk moves 58 → 52 with "revised by 9 late events". A clear "event time vs processing time" moment. | 2.5 h | Condense 30 %, Mobility impact |
| 7 | **Partner SLA Watchdog (saga timeouts)** | Partner calls (charger slot, dealer slot, Part-B update) can be silently ignored. The dispatcher assumes a slot exists when it doesn't. Who: dispatcher, partner manager. | The transform tracks every `partner.call` in workflow with an expected `partner.*.ack` (raw.ops) within a per-party SLA. No ack in time → `partner.ack_overdue` (alerts), the dependent option is downgraded (`PARTNER_UNCONFIRMED`) and the next-best option is offered. A late ack after that → `partner.ack_late`. | Clone tiles get an SLA clock. Inbox item: "VoltGrid did not confirm STN-B in 60 s; falling back to STN-A". | Pause the VoltGrid clone (its consumer group stops) → its lag climbs in X-Ray → after 60 s the charge option on DL-17 greys out with a reason → resume VoltGrid: it catches up from its offset, and nothing is lost. Shows Kafka decoupling and the saga in one shot. | 2 h | Condense 30 %, Completeness |
| 8 | **Clean & Quiet Zones (time-windowed geofences)** | School zones (07:00–09:30) and hospital silence zones need speed caps, and diesel bans at peak. Fleets find out from fines. Who: city traffic cell, fleet safety. | `zone.policy` (raw.context) defines synthetic polygons with time windows. Stage D checks route segments × ETA against the active windows → `geofence.policy_conflict` (alerts) *before* entry, and adds an option constraint `ZONE_POLICY` (diesel V-03 can't take the SEG-21 shortcut at 08:10). Overspeed inside a zone → `geofence.speed_advisory`. | Polygons drawn on the City Twin that pulse while their window is active; the conflicting route segment is hatched | The clock passes 07:00 → the school polygon lights up → V-03's planned route turns hatched → the option set swaps in an EV handoff with reason `ZONE_POLICY`. 10 s quick cut. | 2 h | Mobility impact (geofencing domain) |
| 9 | **Sensor Truth: when the vehicle itself is wrong** | A stuck thermistor or a frozen SoC either causes false alarms or hides real ones. Who: maintenance manager. | Stage D tests each sensor stream for flatline (variance 0 for 5 min while moving), impossible jumps (SoC +15 % without charging) and disagreement (battery temp vs ambient + load) → `sensor.suspect` (state). The affected factor becomes **unknown/provisional** instead of trusted (`SENSOR_SUSPECT`). Recovery → `sensor.recovered`. | The factor bar for H or E becomes hatched grey with "sensor suspect: flatline 31.0 °C × 6 min". The maintenance queue gets a "check sensor" job. | EV-12's battery temp reads exactly 31.0 for 6 min while it climbs a flyover. Instead of a calm green H, FleetPulse says "we don't know". This directly shows the "honest about uncertainty" principle. | 1.5 h | Completeness, Innovation |
| 10 | **Kerb Rendezvous (micro-consolidation)** | Two vans from the same fleet arrive at the same building cluster within minutes and use two bays (or double-park twice). Who: dispatcher, yard coordinator, city. | A cross-vehicle join in stage D: trips whose zone/stop centroids are within 400 m and whose ETAs are within 10 min → `consolidation.suggested` (workflow) with the kerb minutes and km saved. The donor van's energy and health are checked in stage E. Driver acceptance comes back as `consolidation.accepted` (raw.ops). | Two route lines converge into one bay icon; the suggestion card reads "1 bay instead of 2 · 9 kerb-min saved · simulated" | Two van trails bend toward one pin, merge, and the bay counter drops by one. A good 8-second cut for "the city benefits too". | 2.5 h | Mobility impact |
| 11 | **Range Cone (honest arrival SoC)** | Arrival SoC is shown as one number, but AC load in 34 °C heat and stop-go traffic shift it by several percent. Who: EV energy planner, driver. | Stage E computes P10/P50/P90 arrival SoC from the live apparent temperature (already in `raw.context` `weather.observation`) as an AC-load term, plus segment congestion as a stop-go term. The reserve check uses **P10**, not P50 (`RESERVE_AT_RISK_P10`). Emitted inside `trip.state` as `energy_band`. | A cone along the route on the map that widens with uncertainty; the energy card shows "arrive 18–24 %" | The live Open-Meteo temperature rises → the cone widens → a charging option that passed on P50 now fails on P10, and the reason is shown. 10 s. | 2 h | Mobility impact (EV) |
| 12 | **Kerb Externality Meter** | Cities can't see how many lane-minutes delivery vans block while bays are full. Who: city/traffic authority. | When a bay is full (`zone.status`) and a van is at speed 0 within 50 m of it, stage D counts `double_park_min` per zone and hour → `city.kerb_pressure` (alerts) once a threshold is passed, anonymised and without vehicle IDs (reuses the Data Diet city policy). | The Ward War-Room tile gets a kerb heat strip and a "suggest a time-window bay booking" recommendation | Z-1 glows amber: "38 lane-blocking minutes this hour (simulated)" → the city acknowledges → the bay booking window changes. | 1.5 h | Mobility impact |
| 13 | **Two-Key Handoff (dispatcher + driver)** | A handoff the dispatcher approves can still fail because the donor driver is mid-drop and never saw it. Who: dispatcher, driver. | After `action.review` accepts a handoff, the transform puts the option in `pending_driver` and waits for `driver.ack` (raw.ops, sent from the driver PWA when the van is stopped). No ack in 90 s → it falls back to the next feasible option and emits `action.fallback` (workflow). | The driver PWA shows an "Accept handoff" sheet only when stopped; the dispatcher card has a two-key indicator | Phone and desktop side by side: dispatcher approves → key 1 ✓ → the driver's phone shows the sheet when the van stops → key 2 ✓ → the handoff becomes final in the ledger. | 1.5 h | Completeness, Presentation |
| 14 | **Site Dwell Scorecard** | Gated housing societies and malls with lift or security queues make "service time" a guess, and shippers blame carriers. Who: shipper, dispatcher. | `delivery.status` arrived → delivered gaps are windowed per consignee site → `site.dwell_profile` (state, p50/p90). Stage E uses p90 dwell instead of the static `service_min` (`SITE_DWELL_HIGH`). The SLA evidence pack cites it for consignee-site attribution. | The QuickKart clone gets a "slowest sites" list; the trip card shows "this site: p90 14 min" | A short cut: DL-23's ETA moves 6 min later *before* arrival because its site's p90 dwell is long; the shipper sees the reason. | 1.5 h | Mobility impact |

**Suggested pick, given the existing backlog:** do #1, #3 and #5 if the Condense deployment is green (each is a
direct "look what Condense does" shot). Add #2 if the dispatch story needs a stronger "why this option". #4 is
the cheapest way to make the clones' existence *mean* something. #9 and #13 are the best 1.5-hour fillers.

---

## 2. Build specs for the top 5

### 2.1 Rule Studio: say it, shadow it, ship it (3 h)

**Events**
- In (raw.ops): `rule.proposed {rule_id, version, dsl, author, text}`, `rule.activated {rule_id, version, approved_by}`,
  `rule.retired {rule_id}`.
- Out: `rule.shadow_report {rule_id, matches_backtest, matches_live, sample_trip_ids, window_min}` (state, every 30 s
  and on proposal), `rule.match {rule_id, trip_id, vehicle_id, values, cited_event_ids}` (alerts, live rules only,
  with hysteresis: fires once per trip until it clears).

**DSL (kept small on purpose).** `{"when": [[field, op, value], ...], "all": true, "severity": "watch|urgent",
"message": "..."}`. Fields come from an allowlist of trip-state values: `risk`, `eta_slack_min`, `soc_pct`,
`arrival_soc_pct`, `dist_to_nearest_station_km`, `vehicle_type`, `hour_local`, `reason_codes`, `zone_wait_min`.
Ops: `< <= > >= == in contains`. No code execution and no regex. Stage B rejects an invalid DSL with
`RULE_INVALID` (to rejected).

**Transform pseudo-code** (`condense/fleetpulse-processor/fleetpulse_processor/rules.py`)
```
on rule.proposed:   rules[id] = {dsl, mode: "shadow"}; emit shadow_report(backtest(ring))
on rule.activated:  rules[id].mode = "live"   # only if version matches; else 409-style conflict event
after _recompute(trip, state):
    ring.append(view(state))                  # last 300 trip-state views
    for r in rules:
        hit = all(eval(c, view(state)) for c in r.when)
        if r.mode == "shadow": r.shadow_hits += hit
        elif hit and not r.open[trip]: emit rule.match; r.open[trip] = True
        elif not hit: r.open[trip] = False
every 30 s scenario time: emit rule.shadow_report per shadow rule
```
**Backend:** `POST /api/rules/compile {text}`. Claude (tool-runner, JSON schema output) or the offline template
picker produces the DSL; the backend validates it against the allowlist and publishes `rule.proposed`. The backend
never evaluates a rule.

**UI sketch**
```
┌ Rules ───────────────────────────────────────────────────────────────┐
│ "warn if an EV under 20% is >5 km from a charger after 6pm"  [Draft] │
│  soc_pct < 20  ·  dist_to_nearest_station_km > 5  ·  hour_local ≥ 18 │
│  SHADOW  would have fired 3× / 10 min   ▁▂▅▂▁   EV-12 EV-31 EV-07    │
│  [Promote to live]  (needs approval)        source: condense.rules   │
└──────────────────────────────────────────────────────────────────────┘
```
**Acceptance test:** `tests/test_rules.py`. Feed S1 to `Processor`, inject `rule.proposed` with `risk > 60` at t = 0:
the shadow report counts DL-17 and there is no `rule.match`. Inject `rule.activated`: exactly one `rule.match` for
TR-09, with `cited_event_ids` present. A DSL with field `__import__` → rejected with `RULE_INVALID`. DL-17's
canonical numbers are unchanged.

### 2.2 Domino View: second-order delay forecast (2.5–3 h)

**Events**
- In: none new (uses `delivery.plan`, `zone.status`, the backup map in `reference.py`). Optionally
  `delivery.plan.sequence` on later trips for each van in `fleet_scale`.
- Out: each candidate in `trip.state.candidates[]` gains `cascade: [{trip_id, delta_min, late_after}]` and a
  `cascade_cost_min`. New reason code `CASCADE_COST`. `cascade.forecast {root_trip_id, option_id, impacted[],
  net_late_min}` (state), emitted when the chosen option or its cascade changes.

**Transform pseudo-code** (stage E, `_candidates`)
```
for opt in candidates:
    impacted = []
    if opt.kind == "handoff": donor = opt.vehicle
        for t2 in trips_of(donor, after=now): impacted += (t2, BACKUP_HANDOFF_MIN + detour_min(opt))
    if opt.kind in ("charge_stop", "wait"):
        for t2 in later_trips_of(vehicle): impacted += (t2, opt.extra_min)
    if opt.kind == "alt_bay": for t2 in trips_queued_for(opt.zone): impacted += (t2, service_min(t)/capacity)
    for (t2, d) in impacted: late_after = eta(t2) + d > deadline(t2)
    opt.cascade_cost_min = sum(d for late ones) + 0.2 * sum(d for on-time ones)
rank = sort by (feasible desc, own_late_min + cascade_cost_min, eta)    # tie order unchanged for S1
```
Guard: DL-17 must still choose the EV-02 handoff (the canonical number). Check that the cascade weight keeps that,
and record it in an ADR line.

**UI sketch:** on hovering an option card, MapLibre/City Twin draws concentric rings from the root van to each
impacted drop (green = still on time, red = goes late). A chip on the card says `ripple: 1 drop +4 min (on time)`.
The header shows "Blast radius: 3 deliveries".

**Acceptance test:** S1 run → TR-09's handoff candidate has `cascade` with EV-02's own trip at +5 min and
`late_after=false`. The charge-stop candidate has ≥1 impacted trip. `choice` remains the handoff. A synthetic case
with a tight deadline on the donor's trip flips the ranking with `CASCADE_COST` in `rejected_reasons` or ranking notes.

### 2.3 Schema-Drift Quarantine + replay (2.5 h)

**Events**
- In: drifted `vehicle.ev` from a new source `oem-fw-2.1` (generator, Scenario Lab button), with
  `{"soc": 0.42, "batt_temp_f": 95.0, "usable_kwh": 50, "kwh_per_km": 0.35}`.
  `pipeline.mapping_approved {signature, mapping, approved_by}` (raw.ops; add it to `INPUT_TYPES`).
- Out: dead letters as today (rejected.v1), plus `pipeline.schema_drift {signature, count, sample_event_ids,
  proposed_mapping, confidence}` (alerts), `pipeline.mapping_active {signature, mapping}` and
  `pipeline.replayed {signature, count, trips_recomputed}` (state).

**Transform pseudo-code** (`validate.py` + `engine.handle`)
```
handle(raw):
    raw = apply_adapters(raw)                 # mappings approved earlier, keyed by (source, event_type)
    try validate(raw)
    except Rejected as e:
        sig = (raw.source, raw.event_type, frozenset(raw.payload) - known_fields)
        quarantine[sig].append(raw)  (cap 500, drop oldest)
        drift_window[sig] += 1 (60 s)
        if drift_window[sig] >= 5 and sig not in announced: emit schema_drift(propose(sig))
        return [dead_letter]
propose(sig):  name similarity (soc→soc_pct, batt_temp_f→battery_temp_c) + range check
               (values in [0,1] → ×100; 50–140 with *_f → (x−32)/1.8); confidence = share of samples
               that validate after the mapping
on pipeline.mapping_approved: adapters[sig] = mapping
    for raw in sorted(quarantine.pop(sig), key=event_time): outs += handle(raw)   # dedupe protects
    emit pipeline.replayed
```
**UI sketch:** an X-Ray drift card with two JSON columns (`soc: 0.42` → `soc_pct: 42.0`), confidence 100 % (46/46
samples validate), and an **Approve mapping** button that calls the existing action API, which publishes the approval
to raw.ops. After approval the rejected-rate gauge falls and a green "replayed 46" pulse runs back into stage C.

**Acceptance test:** inject 10 drifted events → 10 dead letters plus exactly one `pipeline.schema_drift` whose
proposed mapping makes all 10 validate. Inject `mapping_approved` → `pipeline.replayed.count == 10`, EV-1x's
`vehicle.ev` state is populated, and replaying the same approval twice produces no duplicate trip versions.

### 2.4 Data Diet: each party sees only its share (2 h)

**Events**
- In: none new; it runs on `trip.state`, `alert.*`, `city.hazard_*`, health and incident events already produced.
  `share.policy_changed {version, policy}` (raw.ops) lets a compliance user tighten the policy (human-approved).
- Out (workflow.v1, key = party): `share.insurer`, `share.city`, `share.customer`, `share.oem`, `share.cpo`, each
  `{source_event_id, policy_version, fields, redactions: [{field, rule}]}`.

**Policy (in `reference.py`, versioned)**
```
insurer:  allow [trip_id, vehicle_id, speed_trace, accel, location]   when incident_open else [trip_id, risk_band]
city:     allow [cell_h3_8, hazard_kind, mean_speed, count]  transform location→cell, delay 5 min, drop vehicle_id
customer: allow [delivery_id, eta_window, status]           drop location entirely
oem:      allow [vehicle_id, dtc, duty_cycle, temp_stats]   drop location, hash driver_id(salt=run_id)
cpo:      allow [station_id, arrival_window, kw_needed]     drop delivery details
```
**Transform pseudo-code:** `for out in outs: for party, rule in POLICY.items(): if rule.matches(out.event_type):
emit share(party, project(out.payload, rule))`. `project` is a pure function with one function per transform.
Clone consumer groups subscribe to `share.<own party>` only, which replaces backend-side packet assembly where it
exists today.

**UI sketch:** `/share`, a five-column matrix: rows = fields of the selected source event, columns = parties, each
cell ✓ value / ▒ redacted (rule name on hover). The policy version and "applied in condense.fleetpulse-processor"
appear in the footer.

**Acceptance test:** a property test over the S1 outputs checks that no `share.city` payload contains `vehicle_id`,
`driver_id`, or lat/lon with more than 3 decimals; no `share.customer` contains a location; and `share.insurer`
contains `speed_trace` only while an incident is open. Every share event carries `source_event_id` so its lineage
resolves.

### 2.5 Kill-Switch Proof: crash the transform, get identical decisions (2 h)

**Events**
- In: none.
- Out: `pipeline.checkpoint {seq, processed, input_watermark, decisions_sha256, trips: n}` (state), every 50
  processed events and at the end of the run; `pipeline.started {cold_start: true, from_offset}` (state) on boot.

**Transform pseudo-code**
```
canonical(trip) = (trip_id, version, round(score,1), choice.option_id, sorted(reason_codes), status)
every 50 processed: h = sha256(json.dumps(sorted(canonical(t) for t in trips), sort_keys=True))
                    emit checkpoint(seq=processed//50, h)
main.py on boot: emit pipeline.started; with FP_REBUILD=1 use a fresh group / auto.offset.reset=earliest
                 so in-memory state rebuilds from the 30-min retained inputs; dedupe stops double outputs
```
Note: `derived()` uses UUIDs and wall-clock `computed_at`, so the hash must cover only canonical decision fields.
Alert lifecycle uses scenario time, so the hash is stable across runs (verify this in the test).

**UI sketch:** an X-Ray strip `#1 ✓ 3f9a… #2 ✓ 81c0… #3 ✓ …` with a "before restart" and an "after restart" row
aligned by `seq`, plus "duplicate alerts after restart: 0" (computed from alert IDs in the projector).

**Acceptance test:** run S1 through `Processor` → list of checkpoint hashes A. A new `Processor`, same input → B, with
A == B. Run 300 events, discard the processor, then a new one replays from event 0 with duplicates of the first 300
interleaved → identical final hash and no repeated `alert.opened` for the same trip. Recording check: stop and start
the deployed transform in the Condense UI and see matching hashes in X-Ray.

---

## 3. Where they land in the ≤5-minute video

| Slot (from IDEATION §7) | Add |
|---|---|
| 0:20–0:50 Condense UI | #5: stop and start the transform on camera, hashes match (also covers rule §10 "pipeline running") |
| 0:50–1:30 X-Ray | #3: drift → approve → replay (red particles turn green), 20 s |
| 1:30–2:30 Dispatch | #2: ripples explain the option ranking; #6 ghost van as a 5-second aside |
| 2:30–3:30 Theatre | #4: the share matrix as the "who sees what" beat right after the clones react |
| 4:10–4:40 Agents / humans | #1: plain English → shadow → promote ("agents propose, humans decide" applied to rules) |
