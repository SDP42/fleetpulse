"""Partner fan-out and partner replies — decided inside the transform (v2 "Sandbox City").

Stage F: `PartnerRouter.route(state, trip)` decides which party around a delivery needs to hear what, and emits
`partner.request` events to workflow.v1 (one per party/subject, deduplicated). Each sandbox clone is a separate
consumer group that reads only its own `party`.

Stages B/E: replies come back as `partner.<party>.<verb>` events on raw.ops.v1 and change the decision
(`PartnerState`): a confirmed CPO slot removes the queue wait; a rejected slot makes that option infeasible; a dealer
booking makes a van unavailable as a backup; a city closure closes the segment; a safe-drop shortens service time.
No new topics: only new event types inside raw.ops.v1 and workflow.v1.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any

PARTIES = ("cpo", "dealer", "insurer", "shipper", "chat", "city", "eway")

# accepted replies → required payload fields
REPLIES: dict[str, tuple[str, ...]] = {
    "partner.cpo.slot_confirmed": ("station_id", "trip_id"),
    "partner.cpo.slot_rejected": ("station_id", "trip_id"),
    "partner.dealer.slot_booked": ("vehicle_id",),
    "partner.dealer.mobile_van": ("vehicle_id",),
    "partner.insurer.claim_opened": ("vehicle_id",),
    "partner.shipper.penalty_waived": ("delivery_id",),
    "partner.shipper.penalty_disputed": ("delivery_id",),
    "partner.chat.safe_drop": ("delivery_id",),
    "partner.chat.keep": ("delivery_id",),
    "partner.city.closure": ("segment_id",),
    "partner.city.ack": ("hotspot_id",),
    "partner.eway.partb_updated": ("delivery_id", "vehicle_no"),
}
SAFE_DROP_SERVICE_MIN = 2.0


class PartnerState:
    """What partners have told us; read by stage E."""

    def __init__(self) -> None:
        self.slots: dict[tuple[str, str], dict] = {}  # (trip_id, station_id) → {status, ...}
        self.unavailable: dict[str, dict] = {}  # vehicle_id → booking
        self.refs: dict[str, list[dict]] = {}  # trip_id → partner references shown in the state
        self.safe_drop: set[str] = set()  # delivery_ids

    def note(self, tid: str | None, ev: dict) -> None:
        if not tid:
            return
        p = ev["payload"]
        ref = {"type": ev["event_type"], "event_id": ev["event_id"], "at": ev["event_time"],
               "ref": p.get("reservation_id") or p.get("booking_id") or p.get("claim_id") or p.get("ticket") or p.get("ref")}
        self.refs.setdefault(tid, []).append(ref)
        del self.refs[tid][:-8]

    def slot(self, tid: str, sid: str) -> dict | None:
        return self.slots.get((tid, sid))


def apply_reply(proc: Any, ev: dict, now: datetime) -> list[str]:
    """Stage E input: a partner reply changes facts the next recompute uses. Returns affected trip ids."""
    ps: PartnerState = proc.partners
    et, p = ev["event_type"], ev["payload"]
    by_delivery = lambda d: next((k for k, t in proc.trips.items() if t["delivery_id"] == d), None)  # noqa: E731
    tid: str | None = p.get("trip_id") or (by_delivery(p["delivery_id"]) if p.get("delivery_id") else None)
    affected: list[str] = []
    if et in ("partner.cpo.slot_confirmed", "partner.cpo.slot_rejected"):
        ps.slots[(p["trip_id"], p["station_id"])] = {"status": "confirmed" if et.endswith("confirmed") else "rejected",
                                                     "reservation_id": p.get("reservation_id"), "reason": p.get("reason")}
        affected = [p["trip_id"]] if p["trip_id"] in proc.trips else []
    elif et in ("partner.dealer.slot_booked", "partner.dealer.mobile_van"):
        ps.unavailable[p["vehicle_id"]] = {"kind": "mobile_van" if et.endswith("mobile_van") else "workshop",
                                           "from": p.get("slot_start"), "booking_id": p.get("booking_id")}
        tid = next((k for k, t in proc.trips.items() if t["vehicle_id"] == p["vehicle_id"]), None)
        affected = [k for k, t in proc.trips.items() if t.get("alert") or t["vehicle_id"] == p["vehicle_id"]]
    elif et == "partner.city.closure":
        seg = p["segment_id"]
        base = proc.roads.get(seg, {})
        proc.roads[seg] = {**base, "segment_id": seg, "mean_speed_kph": 2.0, "baseline_speed_kph": base.get("baseline_speed_kph", 30.0),
                           "distinct_vehicles": max(3, base.get("distinct_vehicles", 3)), "closed": True,
                           "closure_reason": p.get("reason", "city closure"), "at": now, "event_id": ev["event_id"]}
        affected = [k for k, t in proc.trips.items() if seg in t.get("route_segments", [])]
    elif et == "partner.chat.safe_drop" and tid:
        ps.safe_drop.add(p["delivery_id"])
        affected = [tid]
    elif tid and tid in proc.trips:
        affected = [tid]
    for k in set(affected + ([tid] if tid else [])):
        if k in proc.trips:
            ps.note(k, ev)
            proc.trips[k]["parents"].append(ev["event_id"])
    return [k for k in affected if k in proc.trips]


class PartnerRouter:
    """Stage F: who needs to know. Dedupe key per party+subject so a partner hears once per meaningful change."""

    def __init__(self) -> None:
        self.sent: dict[str, Any] = {}

    def _once(self, key: str, sig: Any) -> bool:
        if self.sent.get(key) == sig:
            return False
        self.sent[key] = sig
        return True

    def route(self, state: dict, vtype: str | None, faults: list[str]) -> list[tuple[str, dict]]:
        """Return [(party, request_payload)] for one fresh trip state."""
        out: list[tuple[str, dict]] = []
        tid, did, vid = state["trip_id"], state["delivery_id"], state["vehicle_id"]
        comp = state["risk"]["components"]
        late = state["lateness_min"]
        cands = state.get("candidates") or []
        top = next((c for c in cands if c.get("rank") == 1), None)
        base = {"trip_id": tid, "delivery_id": did, "vehicle_id": vid, "risk": state["risk"]["R"], "eta": state["eta"],
                "deadline": state["deadline"], "lateness_min": late}

        # CPO: an EV whose arrival charge is short, or whose best option is a charging stop → reservation request
        charge = [c for c in cands if c["candidate_id"].startswith("charge:") and not any(
            ch["code"] == "STATION_AVAILABLE" and not ch["ok"] for ch in c["constraint_checks"])]
        arr, res = state.get("arrival_soc_pct"), state.get("reserve_pct") or 10
        short = arr is not None and arr < res + 5  # arriving at or near the reserve floor
        if vtype == "ev" and charge and (short or (comp.get("E") or 0) >= 0.4 or (top and top["candidate_id"].startswith("charge:"))):
            best = min(charge, key=lambda c: c["lateness_min"])
            sid = best["candidate_id"].split(":", 1)[1]
            if self._once(f"cpo:{tid}", sid):
                out.append(("cpo", {**base, "verb": "reserve", "station_id": sid, "arrival_soc_pct": state.get("arrival_soc_pct"),
                                    "reserve_pct": state.get("reserve_pct"), "option_eta": best["eta"]}))
        # Dealer: health component high or fault flags → job card with the evidence
        if (comp.get("H") or 0) >= 0.5 or faults:
            if self._once(f"dealer:{vid}", tuple(sorted(faults)) or round((comp.get("H") or 0), 1)):
                out.append(("dealer", {**base, "verb": "service_job", "fault_flags": faults,
                                       "health_component": comp.get("H"), "reason_codes": state["reason_codes"]}))
        # Insurer: critical risk with a safety or health trigger → FNOL draft (sealed later in the ledger)
        if state["risk"].get("critical") or (comp.get("S") or 0) >= 0.6:
            if self._once(f"insurer:{tid}", True):
                out.append(("insurer", {**base, "verb": "fnol_draft", "safety_component": comp.get("S"),
                                        "reason_codes": state["reason_codes"], "evidence_event_ids": state.get("parents", [])[-6:]}))
        # Shipper: SLA clock whenever the expected lateness moves by 5-minute steps
        bucket = int(late // 5) if late > 0 else 0
        if self._once(f"shipper:{did}", bucket) and (late > 0 or self.sent.get(f"shipper-seen:{did}")):
            self.sent[f"shipper-seen:{did}"] = True
            rc = set(state["reason_codes"])
            attribution = "road" if {"ROAD_DELAY", "WATERLOGGING_HAZARD", "ROAD_CLOSED"} & rc else \
                "consignee site" if {"BAY_WAIT", "ZONE_STALE"} & rc else "carrier"
            out.append(("shipper", {**base, "verb": "sla_update", "attribution": attribution, "reason_codes": state["reason_codes"]}))
        # First-Attempt Guard: ask the customer before the van arrives, so the first attempt does not fail
        fa = state.get("first_attempt") or {}
        prev = self.sent.get(f"chat-fa:{did}")
        if fa.get("status") == "flagged" and (prev is None or (fa.get("risk") or 0) >= prev + 0.2):
            self.sent[f"chat-fa:{did}"] = fa.get("risk") or 0  # ask once; again only if the risk climbs further
            out.append(("chat", {**base, "verb": "pre_arrival_check", "customer": state.get("customer"),
                                 "window": state.get("eta_interval"), "first_attempt_risk": fa.get("risk"),
                                 "factors": [f["code"] for f in fa.get("factors", [])], "options": fa.get("options", ["reschedule"])}))
        # Customer chat: proactive message once lateness crosses 10-minute steps
        if late >= 10 and self._once(f"chat:{did}", int(late // 10)):
            out.append(("chat", {**base, "verb": "proactive_delay", "customer": state.get("customer"),
                                 "window": state.get("eta_interval"), "options": ["keep", "reschedule", "safe_drop", "green_slot"]}))
        # e-way bill: the chosen action moved the load to another vehicle
        choice = state.get("choice") or {}
        if str(choice.get("candidate_id", "")).startswith("reassign:"):
            nv = choice["candidate_id"].split(":", 1)[1]
            if self._once(f"eway:{did}", nv):
                out.append(("eway", {**base, "verb": "partb_update", "from_vehicle": vid, "to_vehicle": nv}))
        return out

    def route_hazard(self, hz: dict) -> list[tuple[str, dict]]:
        """City control room: crowd-sensed hazard cells, anonymised (no vehicle ids)."""
        p = hz["payload"]
        key = p.get("hotspot_id")
        status = "cleared" if hz["event_type"] == "city.hazard_cleared" else "open"
        if not key or not self._once(f"city:{key}", status):
            return []
        return [("city", {"verb": "hazard_cell", "hotspot_id": key, "status": status, "name": p.get("name"),
                          "lat": p.get("lat"), "lon": p.get("lon"), "confidence": p.get("confidence"),
                          "distinct_vehicles": p.get("distinct_vehicles"), "rain_mm_h": p.get("rain_mm_h")})]
