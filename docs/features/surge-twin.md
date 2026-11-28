# Festival-surge digital twin

**Problem.** Festival peaks (Sept–Nov) raise order volume sharply; planners guess how many vans, bays and chargers to add.

**How** (`insights.surge_twin`). Monte-Carlo of a 4-hour wave: Poisson orders (6/h × multiplier), multi-drop
vans, lognormal legs slowed by traffic, bay queues, charging top-ups, 90-min promise. A van-count sweep uses
common random numbers so only the van count changes.

**Example.** ×1.5 demand: 5 vans reach 99 % on time; ×2.0: 82 % with 5 vans, 7 vans needed for ≥95 %.

**First version was wrong** (sent vans back to the depot after every drop → 12 % on-time); rewritten and
re-checked before shipping. Synthetic planning model; assumptions returned with every result.
