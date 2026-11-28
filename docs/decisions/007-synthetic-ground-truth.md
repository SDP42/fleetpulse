# ADR-007 · Synthetic data with a hidden ground truth

**Context.** Rules §14 require synthetic or licensed data. Models need labels; a generator that emits
the same values the rules use would make ML look useless or trivially perfect.

**Decision.** The dataset generator draws a hidden truth (true congestion, true bay wait, rain slowdown,
noise) and emits only what sensors would see (noisy probes, too few vehicles, missing bay feeds). Labels
are true completion times. Train/test use disjoint seed ranges.

**Consequences.** Evaluation is honest about the simulator: improvements come from signals the rules
ignore. Results describe the simulator, not real-world performance — stated wherever metrics appear.
