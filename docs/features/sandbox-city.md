# Sandbox City: partner clones on one stream (`/c/<name>`)

**Problem.** Every company around a delivery (charge-point operator, dealer, insurer, shipper, customer, ward
control room, tax desk) works from its own late, partial picture. FleetPulse already had the evidence; v2 makes each
party a real, separate consumer of the stream that can answer back.

**How it works (Condense stays the brain).**
1. **Fan-out in the transform (stage F).** `fleetpulse_processor/partners.py` (`PartnerRouter`) decides who must
   hear about a fresh trip state and emits `partner.request` with a `party` field to `workflow.v1`, deduplicated per
   party and subject. The rules are listed below.
2. **One consumer group per clone.** In kafka mode each clone is its own group (`outliers_clone-<name>-v1`) on
   `workflow.v1` and keeps only its party. In local or failover mode the projector hands over the same records,
   labelled `via: in-process`. The first path to deliver wins; the other is deduplicated by event id.
3. **Replies go back through Condense.** A button in a clone sends `partner.<party>.<verb>` to `raw.ops.v1`.
   Stage B validates the required fields (`MISSING_FIELD`, `UNKNOWN_TYPE` → dead letter) and stage E changes the
   decision. Actions are idempotent by `request_id` and recorded in the ledger.

| Clone (fictional) | Modelled on | Hears when (stage F) | Reply → effect (stage E) |
|---|---|---|---|
| **VoltGrid** `/c/voltgrid` | OCPI 2.2.1-style CPO | EV arrives within 5 pts of reserve, energy ≥ 0.4, or the best option is a charging stop | accept → charging option loses its queue wait (`CPO_SLOT` ok); reject → option infeasible |
| **ServiceBay** `/c/servicebay` | dealer service scheduling | health ≥ 0.5 or fault flags | book / mobile van → van fails `AVAILABLE` as a backup |
| **ShieldSure** `/c/shieldsure` | insurer FNOL intake | critical risk or safety ≥ 0.6 | open claim → recorded in lineage + ledger |
| **QuickKart** `/c/quickkart` | marketplace SLA console | lateness moves by 5-min steps (with road / site / carrier attribution) | waive / dispute → recorded |
| **PulseChat** `/c/pulsechat` | conversational delivery updates | lateness crosses 10-min steps | safe-drop → service 2 min, ETA improves; later → promise moves (`customer.reschedule`) |
| **Ward War-Room** `/c/wardroom` | ward control room | crowd-sensed hazard cell opens/clears (anonymised) | close road → segment closed, `ROAD_CLOSED`, trips re-plan |
| **eWay Sandbox** `/c/eway` | GST e-way bill Part-B (generic) | a handoff was chosen | file → recorded |

Every clone shows a **SANDBOX · synthetic** ribbon, its consumer group and lag, a live inbox whose event ids open in
X-Ray, and a 600 ms "receive" glow when a record lands. Brands, marks and data are fictional; no real company's
name, logo or look is used. Nothing is filed, charged or claimed anywhere.

**Budget.** No new topics (9 of 10 used): only new event types inside `workflow.v1` and `raw.ops.v1`.
Seven clone consumer groups on a shared cluster, each a light poller (50 records / 1 s).

Tests: `tests/test_partners.py` (fan-out once per step, DL-17 reaches VoltGrid, rejects for unknown or
incomplete replies, slot confirmation and rejection, dealer booking, safe-drop ETA).
