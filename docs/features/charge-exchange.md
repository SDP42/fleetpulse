# Charge Exchange

**Problem.** When several EVs run short of reserve at once, charger ports go to whoever asks first. The van that is
barely short and has 40 minutes of slack takes the port; the van that is far below reserve and nearly late waits in the
queue and misses its promise.

**Who benefits.** The energy desk (fewer late deliveries from charging), drivers (a matched port, not a guess), and the
charge-point operator (a predictable book instead of a queue at the plug).

**How it works.** It runs inside the `fleetpulse-processor` transform, in stage E.
1. Each recompute, every en-route EV with `LOW_RESERVE` places or refreshes a bid:
   `priority = 2 × reserve gap (pp) + max(0, 15 − slack min)`. When the EV recovers or finishes, its bid is withdrawn.
2. The book clears against live, online stations: free ports first, then queue slots at 7 minutes each.
3. Price per kWh = synthetic tariff ₹18 × time-of-day multiplier (1.3 peak 09–12 and 18–22 IST, 0.8 before 06) ×
   (1 + 0.15 × queue length).
4. The same bids are also cleared first-come-first-served. `late_min_saved_vs_fcfs` is the measured difference in late
   minutes, so the claim is computed, not asserted.
5. A fill is emitted only when a vehicle's match changes: `exchange.fill` on `workflow.v1`, with key `exchange:{vehicle}`.
   No new topic.

**Where in the code.** `condense/fleetpulse-processor/fleetpulse_processor/exchange.py` (matcher) and its hook in
`engine.py` `_recompute`; `GET /api/exchange` in `backend/app/routers/city.py`; `landing/src/apps/pages/Exchange.tsx`.

**Try it.** Start a run and open `/exchange`. EV-07 (TR-09) bids as soon as its arrival SoC falls below 10 %. Tests:
`tests/test_exchange.py` (priority beats FCFS when ports are scarce; S1 emits a fill for EV-07).

**Limits.** Tariffs and queue times are synthetic. Bids are placed by the transform for the fleet's own vans; there is
no external market. The Condense deployment needs the processor redeployed with this code (see `docs/condense-deploy.md`).
