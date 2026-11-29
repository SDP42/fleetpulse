# Golden-Hour crash response

**Problem.** After a crash, minutes decide outcomes. Telematics knows the impact first, but nobody routes that to an
ambulance, clears the corridor or opens the insurance claim.

**How it works (pulse-city transform).** A `vehicle.impact` with peak g ≥ 4 opens `emergency.incident` on `alerts.v1`:
the nearest trauma hospital (8 Mumbai hospitals), a golden-hour clock (dispatch, ambulance ETA at 32 km/h, to hospital,
within 60 min or not) and the ambulance corridor. It sends two `partner.request` records on `workflow.v1`: ambulance
dispatch and a ShieldSure FNOL with sealed evidence IDs. Every van within 1.2 km of the corridor gets `emergency.yield`.
Each van is handled once per 10 minutes.

**Where.** `condense/pulse-city/pulse_city/engine.py` (`_crash`), `GET /api/emergency`, `/city` golden-hour panel and
red corridor, `/driver` "Ambulance corridor nearby" card, Command "Crash" issues.

**Try it.** Scenario Lab → **Crash**. Test: `tests/test_golden_hour.py`.

**Limits.** Synthetic; no real emergency service is contacted. The pulse-city instance in Condense must be redeployed
with this code; until then the in-process copy stands down and `scripts/smoke.sh` warns.
