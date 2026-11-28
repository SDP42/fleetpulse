# First-Attempt Guard

**Problem.** In Indian last-mile delivery a large share of failed deliveries are first attempts that fail at the door:
the receiving desk has closed, nobody acknowledged the slot, cash is not ready. Each one costs a second trip and a
day's delay. Fleets learn about it when the driver is already standing there.

**What it does (stage E, in Condense).** Every delivery carries a seeded, synthetic receiver profile (when the
receiving desk closes, cash on delivery, whether a safe-drop is allowed, whether the slot was acknowledged).
For each fresh trip state the transform scores the first-attempt risk with explainable points:

| Factor | Points |
|---|---|
| ETA after the receiving desk closes | +45 |
| late end of the ETA window passes closing time | +20 |
| more than 15 min late and the slot not acknowledged | +20 |
| cash on delivery with no safe-drop allowed | +10 |

At ≥ 40 the delivery gets reason code `FIRST_ATTEMPT_RISK`, and stage F sends PulseChat a `pre_arrival_check`
(once per delivery, again only if the risk climbs by 20 more). The customer chooses safe-drop or a later slot. That
reply goes back through Condense, the risk resolves, and the state records `first_attempt.avoided = true`.

**Where you see it.** `/ops` drawer ("First attempt likely to fail · 70" with the reasons), PulseChat's "Before we
arrive" message (Safe-drop is only offered where allowed), Insights ("failed first attempts avoided (simulated)").

**Canonical case.** DL-17: the grocer's receiving dock closes at 10:50, the van would arrive about 10:53 and the slot
was never acknowledged → risk 70 → the customer picks safe-drop in PulseChat → resolved, counted as avoided.

Tests: `tests/test_first_attempt.py`. The receiver profiles are synthetic and derived from a hash of the delivery
id, so the scenario's random stream and every canonical number are unchanged.
