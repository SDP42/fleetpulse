# Counterfactual replay

**Problem.** After a late delivery nobody knows whether acting earlier would have helped.

**How** (`backend/app/features/counterfactual.py`). The generator is seeded and the processor is
deterministic, so we replay *identical* inputs in a sandbox: once with no decision (wait), once per
feasible option at the chosen minute, and once per decision time for the best option.

**Result on S1.** Waiting → +15.8 min late; EV-02 handoff at 10:05 → on time; deciding at 10:01:30 is
still +11 min because bay Z-1 fills afterwards — deciding *too early* can lock in a worse bay.

**Try it.** `GET /api/runs/current/trips/TR-09/counterfactual?decision_at_s=300`, or **What-if replay** in the dock.

**Limit.** Projections from a model of the world, not measured outcomes (stated in every response).
