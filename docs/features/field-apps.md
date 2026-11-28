# Connected field apps

## Customer tracking page (`/app/track/?t=…`)
- Link token = delivery id + HMAC signature (`FP_TRACK_SECRET`) — unguessable, contains no personal data; forged links → 404.
- Shows an honest ETA **window**, promised time, delay in minutes, and a rain notice when the route has a hazard.
- When late: pick a later slot or a safe-drop option. A slot choice becomes a `customer.reschedule` event; the
  processor moves the promise, so lateness, alerts, penalties and pending approvals all update. In S1 this took
  DL-17 from +15 min late (R 67) to on time (R 32) and auto-expired the no-longer-needed reassignment.
- Page never shows driver, vehicle or live location.

## Driver app (`/app/driver/`, installable PWA)
- Current delivery, ETA vs due, reasons, bay, battery, hazards on route, and **handoff orders** (only for the two
  vehicles involved) when a reassignment is approved.
- One-tap reports while stopped: road blocked → `road.status`, bay full → `zone.status`, flooding → crawling
  `vehicle.gps` probe, vehicle issue → `vehicle.health` with `DRV_REPORT`. One report = one probe; it cannot open a
  city flood alert alone.
- Manifest + network-first service worker: opens with a weak signal, live data always preferred.

Both actions are recorded in the audit ledger (`customer.choice`, `driver.report`).
