# Smart charging planner

**Problem.** Fleets plug every EV in the moment it returns — right into the evening peak tariff and grid peak.

**How** (`features/charging.py`, `GET /api/ops/charging-plan`). For each EV: energy for the next shift
(km × kWh/km) plus a 15 % reserve; hourly slots from depot arrival (18:00) to shift start (08:00) are ranked by
blended cost = tariff × time-of-day multiplier + shadow carbon price × grid intensity; the neediest vehicles are
scheduled first within the charger count. Compared against plug-in-on-arrival.

**Result on S1 fleet.** ₹376 vs ₹452 per night for four vans (−16.7 %), every van ready for its shift, no
charging in the 18–22 h peak (test-enforced). Tariff and carbon profiles are illustrative, not a utility schedule.
