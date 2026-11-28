# Promise engine

**Problem.** Delivery promises are fixed marketing slots; dispatchers discover they can't be kept later.

**How** (`GET /api/ops/promise?lat&lon`). For a new order, every vehicle is costed from its live position:
real road time from OSRM (fallback estimate) × current congestion, bay wait, service and a busy penalty, after
health and energy-reserve checks. The window width comes from the held-out model error (MAE 3.4 min → ≈80 % band),
so the quote is honest about uncertainty. Returns the best vehicle, the window and why others were rejected.
