# "Why did it change?"

**Problem.** A risk number that jumps from 28 to 50 with no explanation gets ignored.

**How** (`backend/app/features/changes.py`). The projector compares each new trip state with the previous
one. Each component's change is converted into **points of R** (Δcomponent × weight × 100), reason codes that
appeared or cleared are listed, and ETA, vehicle, band and best-option changes are noted together with the
triggering event. Only meaningful changes are stored (|ΔR| ≥ 2, new or cleared reasons, ETA ≥ 1 min, vehicle,
band or best option).

**Example (S1).** "R 28 → 50 (+22); driven by deadline pressure +14 pts, loading-bay wait +8 pts;
ETA 10:41 → 10:53 (+12 min); new: BAY_WAIT. Triggered by zone.status."

**Where.** `GET /api/runs/current/trips/{trip}/changes`, live `change` WebSocket messages, and the
"Why it changed" list in the dock. Also used in the shift handover report.

**Noise control.** LOW_RESERVE uses hysteresis (raised below 10 %, cleared above 10.5 %) after the change log
revealed it flapping at 9.9 ↔ 10.0 %.
