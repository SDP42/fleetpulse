# Domino View: knock-on cost of every recovery option

**Problem.** Fixing one late delivery can quietly break another: taking the free bay delays the van queued for it,
charging at a full station pushes the EVs already waiting, borrowing a van that is already committed strands its own
drop. Dispatch tools rank options only by the delivery in front of them.

**What it does (stage E, in Condense).** For every candidate option the transform computes `cascade`:
`{minutes, affected[], note}`. The minutes are the knock-on delay pushed onto other active deliveries, and
`affected` lists which ones.

| Option | Knock-on rule |
|---|---|
| alternate bay | each other delivery due at that bay within ±30 min waits one service time |
| charging stop | if no port is free, each EV already planning to charge there waits our charging time |
| reassign to another van | a backup already committed to a delivery would leave it ~30 min late |
| wait / alternate route | none |

Ranking: feasible options are ordered by the delivery's own lateness first, then by knock-on minutes, then by extra
km and wait. So between two equally good fixes, the one that hurts nobody else wins.

**Where you see it.** Every option in the `/ops` drawer shows "No knock-on for other deliveries" or
"Knock-on: DL-57 +6 min".

**Measured on S1:** 468 of 6,238 options generated during the run carried a real knock-on (for example DL-54 taking
bay H-LPL-B1 would push DL-57 by ~6 min). The canonical DL-17 → EV-02 handoff has none and is unchanged.

Tests: `tests/test_domino.py`.
