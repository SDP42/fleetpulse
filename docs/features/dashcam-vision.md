# Dashcam Vision (JUSTIFIED_BY_VISION)

**Problem.** A harsh brake for a pedestrian stepping out looks the same in telematics as a careless one. Counting both
punishes good drivers and inflates delivery risk.

**Who benefits.** Drivers (fair scores), safety leads (coaching aimed at real patterns), insurers (context, not raw counts).

**How it works.**
- The generator emits synthetic edge-camera labels as `vehicle.vision` (`label`, `confidence`, `model:
  dashcam-edge-v1 (synthetic)`) about 2 s before half of the slow-segment brakes. Stage B validates confidence 0–1.
- In the processor, a `harsh_brake` within ±6 s of a justifying label (pedestrian_crossing, cut_in,
  vehicle_stopped_ahead, animal_on_road, signal_jump_ahead) with confidence ≥ 0.6 goes to a `justified` list and does
  **not** feed the S factor of delivery risk.
- The driver fair score gives such brakes a full context discount, with the reason "dashcam: pedestrian crossing (90 %) —
  justified". `/api/safety/overview` reports `justified_by_vision` per driver and `/safety` shows it as a chip.

**Where in the code.** `engine.py` (vehicle block, `VISION_WINDOW_S`, `JUSTIFYING_LABELS`), `validate.py`,
`generator/fleetpulse_generator/scenario.py`, `backend/app/features/insights.py`, `landing/src/apps/pages/Safety.tsx`.

**Try it.** Open `/safety` during a run and pick a driver with braking events. Test: `tests/test_vision.py`.

**Limits.** The labels are synthetic; there is no camera or model inference in this repo. The canonical S1 EV-07 brakes
carry no vision label so the scenario numbers are unchanged.
