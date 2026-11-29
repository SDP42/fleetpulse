"""Stages A–F as one stateful processor.

`Processor.handle(raw)` takes one raw input event and returns a list of `(topic_suffix, key, event)` to
publish. It is transport-agnostic: the Condense runner feeds it from Kafka; the local runner feeds it
in-process for development.
"""
from __future__ import annotations

import copy
from collections import deque
from datetime import datetime, timedelta
from time import perf_counter
from typing import Any

from . import RULE_VERSION
from .contracts import derived, iso, parse_time
from .hazard import HazardDetector
from .metrics import StageMeter
from .first_attempt import FLAG_AT as FIRST_ATTEMPT_FLAG, assess as first_attempt
from .partners import SAFE_DROP_SERVICE_MIN, PartnerRouter, PartnerState, apply_reply
from .exchange import ChargeExchange
from .truth import ChargerTruth
from .reference import (BACKUP_HANDOFF_MIN, CONFIG_VERSION, PLAN_SPEED_KPH, PROFILES, RESERVE_PCT, STATIONS,
                        TRIP_HOTSPOTS, TRIPS, VEHICLES, ZONES)
from .risk import (arrival_soc, charge_minutes, clip, congestion, deadline_pressure, energy_deficit,
                   loading_uncertainty, safety_patterns, score)
from .validate import Rejected, dead_letter, validate

Out = tuple[str, str, dict[str, Any]]

DEDUPE_HORIZON = timedelta(minutes=10)
STALE_AFTER = timedelta(seconds=120)  # scenario-clock freshness for infrastructure feeds
OPEN_THRESHOLD = 60.0
SUSTAIN_OPEN = timedelta(seconds=30)
SUSTAIN_RESOLVE = timedelta(seconds=60)
STATE_HEARTBEAT = timedelta(seconds=30)  # re-emit an unchanged trip state at least this often (scenario clock)
EVENT_WEIGHTS = {"harsh_brake": 1.0, "harsh_accel": 0.8, "overspeed": 1.2}
VISION_WINDOW_S = 6.0
JUSTIFYING_LABELS = {"pedestrian_crossing", "cut_in", "vehicle_stopped_ahead", "animal_on_road", "signal_jump_ahead"}


class Processor:
    def __init__(self) -> None:
        self.seen: dict[str, datetime] = {}
        self.vehicles: dict[str, dict[str, Any]] = {vid: {"driving": deque(), "temp_hist": deque()} for vid in VEHICLES}
        self.roads: dict[str, dict[str, Any]] = {}
        self.zones: dict[str, dict[str, Any]] = {}
        self.stations: dict[str, dict[str, Any]] = {}
        self.truth = ChargerTruth()
        self.exchange = ChargeExchange()
        self.trips: dict[str, dict[str, Any]] = {tid: {**copy.deepcopy(t), "trip_id": tid, "version": 0, "plan": None, "parents": [],
                                                       "choice": None, "status": "en_route", "alert": None}
                                                 for tid, t in TRIPS.items()}
        self.counters = {"in": 0, "processed": 0, "duplicates": 0, "rejected": 0, "out": 0}
        self.hazards = HazardDetector()
        self._side: list[Out] = []
        self.meter = StageMeter()
        self.partners = PartnerState()
        self.router = PartnerRouter()

    # ------------------------------------------------------------------ A. ingest
    def handle(self, raw: Any) -> list[Out]:
        """One event in, outputs out (local mode, tests)."""
        return self.handle_batch([raw])

    def handle_batch(self, raws: list[Any]) -> list[Out]:
        """Stages A–D per event, then stage E once per affected trip for the whole batch (coalescing):
        a poll of 200 GPS fixes recomputes each trip once, not 200 times. Order of side outputs is preserved."""
        m = self.meter
        outs: list[Out] = []
        affected: dict[str, tuple[datetime, dict]] = {}
        t_e = 0.0
        for raw in raws:
            t0 = perf_counter()
            self.counters["in"] += 1
            m.count("A", "in")
            m.count("A", "out")
            m.count("B", "in")
            try:
                ev = validate(raw)
            except Rejected as err:
                self.counters["rejected"] += 1
                m.reject(err.code)
                m.time("B", (perf_counter() - t0) * 1000)
                dl = dead_letter(raw, err)
                outs.append(("rejected.v1", str(dl.get("source_event_id") or "unknown"), dl))
                continue
            now = parse_time(ev["event_time"])
            key = f"{ev.get('run_id')}:{ev['event_id']}"
            if key in self.seen:
                self.counters["duplicates"] += 1
                m.reject("DUPLICATE")
                m.time("B", (perf_counter() - t0) * 1000)
                continue
            self.seen[key] = now
            if len(self.seen) > 5000:
                self.seen = {k: t for k, t in self.seen.items() if now - t < DEDUPE_HORIZON}
            self.counters["processed"] += 1
            t1 = perf_counter()
            m.time("B", (t1 - t0) * 1000)
            m.count("B", "out")
            m.count("C", "in")
            m.count("D", "in")
            hit = self._apply(ev, now)
            m.time("C", (perf_counter() - t1) * 1000)
            m.count("C", "out")
            m.count("D", "out", len(hit))
            side, self._side = self._side, []
            for _tp, _k, o in list(side):  # crowd-sensed hazard cells → city control room (anonymised)
                if str(o.get("event_type", "")).startswith("city.hazard"):
                    for party, req in self.router.route_hazard(o):
                        side.append(("workflow.v1", f"{party}:{req['hotspot_id']}", derived(
                            "partner.request", f"{party}:{req['hotspot_id']}", {"party": party, **req}, parents=[o["event_id"]],
                            run_id=ev.get("run_id"), trace_id=ev.get("trace_id"))))
            outs.extend(side)
            if ev["event_type"] in ("action.review", "customer.reschedule") or ev["event_type"].startswith("partner."):
                # decisions and partner replies must be answered at once, in order, never merged away
                t2 = perf_counter()
                for tid in hit:
                    outs.extend(self._recompute(tid, now, ev, force=True))
                    affected.pop(tid, None)
                t_e += perf_counter() - t2
                m.count("E", "in", len(hit))
            else:
                for tid in hit:
                    affected[tid] = (now, ev)  # latest trigger wins; earlier events are already in the trip's parents
        t3 = perf_counter()
        m.count("E", "in", len(affected))
        for tid, (now, ev) in affected.items():
            outs.extend(self._recompute(tid, now, ev))
        t_e += perf_counter() - t3
        if raws:
            m.time("E", t_e * 1000)
        m.count("E", "out", len(outs))
        t4 = perf_counter()
        m.count("F", "in", len(outs))
        for topic, _k, _o in outs:
            m.routed(topic)
        m.count("F", "out", len(outs))
        m.time("F", (perf_counter() - t4) * 1000)
        self.counters["out"] += len(outs)
        return outs

    def metrics_due(self) -> Out | None:
        """A `pipeline.metrics` record for state.v1 every 5 s (wall clock), or None."""
        if not self.meter.due():
            return None
        ev = self.meter.snapshot(RULE_VERSION, CONFIG_VERSION)
        ev["payload"]["counters"] = dict(self.counters)
        return ("state.v1", "pipeline", ev)

    # ------------------------------------------------------------------ C/D. enrich + correlate
    def _apply(self, ev: dict, now: datetime) -> list[str]:
        et, p, eid = ev["event_type"], ev["payload"], ev["entity_id"]
        vid = ev.get("vehicle_id") or eid
        if et.startswith("vehicle.") or et == "driving.event":
            v = self.vehicles.setdefault(vid, {"driving": deque(), "temp_hist": deque()})
            if et == "vehicle.gps":
                if v.get("gps"):
                    v["prev_gps"] = v["gps"]
                v["gps"] = {**p, "at": now}
                hit: list[str] = []
                for hz in self.hazards.observe(vid, p["lat"], p["lon"], p["speed_kph"], now, ev["event_id"]):
                    kind = hz.pop("event_type")
                    self._side.append(("alerts.v1", hz["hotspot_id"], derived(
                        kind, hz["hotspot_id"], hz, parents=hz["evidence_event_ids"],
                        run_id=ev.get("run_id"), trace_id=ev.get("trace_id"))))
                    hit += [tid for tid, hs in TRIP_HOTSPOTS.items() if hz["hotspot_id"] in hs]
                if hit:  # hazard changed: recompute trips routed through it as well as this vehicle's own
                    own = [tid for tid, t in self.trips.items() if t["vehicle_id"] == vid and t["status"] != "completed"]
                    self._remember(vid, ev["event_id"])
                    return sorted(set(hit + own))
            elif et == "vehicle.ev":
                v["ev"] = {**p, "at": now}
                if p.get("battery_temp_c") is not None:
                    v["temp_hist"].append((now, p["battery_temp_c"]))
            elif et == "vehicle.health":
                v["health"] = {**p, "at": now}
                if p.get("engine_temp_c") is not None:
                    v["temp_hist"].append((now, p["engine_temp_c"]))
            elif et == "vehicle.vision":
                # dashcam edge model label (synthetic): what the camera saw just before a manoeuvre
                v.setdefault("vision", deque()).append((now, p.get("label"), float(p.get("confidence") or 0)))
                while v["vision"] and now - v["vision"][0][0] > timedelta(seconds=30):
                    v["vision"].popleft()
            elif et == "driving.event":
                seen = [(lab, c) for t0, lab, c in v.get("vision", ()) if abs((now - t0).total_seconds()) <= VISION_WINDOW_S
                        and lab in JUSTIFYING_LABELS and c >= 0.6]
                if p["kind"] == "harsh_brake" and seen:
                    # JUSTIFIED_BY_VISION: the camera explains the brake, so it never counts against the driver
                    v.setdefault("justified", deque(maxlen=50)).append((now, p["kind"], p["severity"], seen[-1][0], ev["event_id"]))
                else:
                    v["driving"].append((now, p["kind"], p["severity"]))
            while v["temp_hist"] and now - v["temp_hist"][0][0] > timedelta(minutes=5):
                v["temp_hist"].popleft()
            while v["driving"] and now - v["driving"][0][0] > timedelta(minutes=5):
                v["driving"].popleft()
            self._remember(vid, ev["event_id"])
            return [tid for tid, t in self.trips.items() if t["vehicle_id"] == vid and t["status"] != "completed"] \
                + self._trips_with_backup(vid)
        if et == "weather.observation":
            # real live conditions (Open-Meteo); kept as context for welfare/energy features, not scenario rain
            self.context = {**getattr(self, "context", {}), "weather": {**p, "at": ev["event_time"], "source": ev.get("source")}}
            return []
        if et == "tide.observation":  # live Open-Meteo Marine tide; scored by pulse-city, kept here as context
            self.context = {**getattr(self, "context", {}), "tide": {**p, "at": ev["event_time"]}}
            return []
        if et == "weather.rain":
            self.hazards.rain(p["rain_mm_h"])
            return []
        if et == "road.status":
            self.roads[p["segment_id"]] = {**p, "at": now, "event_id": ev["event_id"]}
            return self._cite([tid for tid, t in self.trips.items() if p["segment_id"] in t["route_segments"]], ev)
        if et == "zone.status":
            self.zones[p["zone_id"]] = {**p, "at": now, "event_id": ev["event_id"]}
            self._cite([tid for tid, t in self.trips.items() if t["zone_id"] == p["zone_id"]], ev)
            return list(self.trips)
        if et == "charger.observed":
            if p.get("station_id") not in STATIONS:
                return []
            before, after = self.truth.observe(p, now)
            st = self.stations.setdefault(p["station_id"], {"station_id": p["station_id"]})
            st.update({k: after[k] for k in ("reliability_score", "ghost", "derated", "delivered_ratio", "observations")})
            if (before["ghost"], before["derated"]) != (after["ghost"], after["derated"]):
                # a trust flip is news in its own right: publish it with the evidence that caused it
                self._side.append(("state.v1", p["station_id"], derived(
                    "charger.truth", p["station_id"],
                    {"station_id": p["station_id"], **after,
                     "flip": "ghost" if after["ghost"] and not before["ghost"] else
                             "derated" if after["derated"] and not before["derated"] else "recovered"},
                    parents=[ev["event_id"]], run_id=ev.get("run_id"), trace_id=ev.get("trace_id"))))
            return self._cite([tid for tid, t in self.trips.items()
                               if VEHICLES.get(t["vehicle_id"], {}).get("type") == "ev"], ev)
        if et == "charger.status":
            keep = {k: v for k, v in (self.stations.get(p["station_id"]) or {}).items()
                    if k in ("reliability_score", "ghost", "derated", "delivered_ratio", "observations")}
            self.stations[p["station_id"]] = {**p, **keep, "at": now, "event_id": ev["event_id"]}
            return self._cite([tid for tid, t in self.trips.items()
                               if VEHICLES.get(t["vehicle_id"], {}).get("type") == "ev"], ev)
        if et in ("delivery.plan", "delivery.status"):
            tid = ev.get("trip_id") or p.get("trip_id")
            if tid not in self.trips:
                return []
            t = self.trips[tid]
            if et == "delivery.plan":
                t["plan"] = {"deadline": parse_time(p["deadline"]), "remaining_km": p["remaining_km"],
                             "service_min": p["service_min"]}
                if isinstance(p.get("receiver"), dict):
                    t["receiver"] = p["receiver"]
            else:
                t["status"] = p.get("status", t["status"])
                if p.get("remaining_km") is not None and t["plan"]:
                    t["plan"]["remaining_km"] = p["remaining_km"]
            t["parents"].append(ev["event_id"])
            return [tid]
        if et == "action.review":
            return self._apply_action(ev)
        if et.startswith("partner."):
            return apply_reply(self, ev, now)
        if et == "customer.reschedule":
            # the customer accepted a later slot: the promise itself changes (new deadline), audited via parents
            tid = next((k for k, t in self.trips.items() if t["delivery_id"] == p.get("delivery_id")), None)
            if not tid or not self.trips[tid]["plan"]:
                return []
            t = self.trips[tid]
            t["plan"]["deadline"] = parse_time(p["new_deadline"])
            t["customer_reschedule"] = {"new_deadline": p["new_deadline"], "option": p.get("option"), "at": ev["event_time"]}
            t["parents"].append(ev["event_id"])
            return [tid]
        return []

    def _cite(self, tids: list[str], ev: dict) -> list[str]:
        """Record an infrastructure event as evidence (parent) of the trips it affects."""
        for tid in tids:
            self.trips[tid]["parents"].append(ev["event_id"])
            del self.trips[tid]["parents"][:-40]
        return tids

    def _remember(self, vid: str, event_id: str) -> None:
        for t in self.trips.values():
            if t["vehicle_id"] == vid:
                t["parents"].append(event_id)
                del t["parents"][:-30]

    def _trips_with_backup(self, vid: str) -> list[str]:
        """A backup vehicle's change can alter another trip's candidate list."""
        if any(t["vehicle_id"] == vid for t in self.trips.values()):
            return []
        return [tid for tid, t in self.trips.items() if t.get("alert")]

    def _apply_action(self, ev: dict) -> list[str]:
        p = ev["payload"]
        tid = ev.get("trip_id")
        if tid not in self.trips:
            return []
        t = self.trips[tid]
        if p.get("expected_version") is not None and int(p["expected_version"]) != t["version"]:
            t["last_action"] = {"request_id": p.get("request_id"), "status": "conflict", "reason": "STALE_VERSION"}
            return [tid]
        action = p.get("action")
        cand = p.get("candidate_id") or ""
        if action == "accept":
            if cand.startswith("reassign:"):
                t["vehicle_id"] = cand.split(":", 1)[1]
                t["choice"] = {"kind": "reassign", "handoff_min": BACKUP_HANDOFF_MIN, "zone": self._best_zone(t)}
            elif cand == "alt_route":
                t["choice"] = {"kind": "alt_route"}
            elif cand.startswith("alt_bay:"):
                t["zone_id"] = cand.split(":", 1)[1]
                t["choice"] = {"kind": "alt_bay"}
            elif cand.startswith("charge:"):
                t["choice"] = {"kind": "charge", "station": cand.split(":", 1)[1]}
        t["last_action"] = {"request_id": p.get("request_id"), "status": "applied" if action == "accept" else action,
                            "candidate_id": cand, "actor": p.get("actor_alias")}
        t["parents"].append(ev["event_id"])
        return [tid]

    # ------------------------------------------------------------------ E. predict + constrain
    def _travel_min(self, t: dict, km: float, *, avoid: str | None = None, free_flow: bool = False) -> tuple[float, dict]:
        mult, detail = 1.0, {}
        if not free_flow:
            for seg, share in t["route_segments"].items():
                road = self.roads.get(seg)
                if seg == avoid or not road:
                    continue
                ratio = road["baseline_speed_kph"] / max(3.0, road["mean_speed_kph"])
                mult += share * max(0.0, ratio - 1)
                detail[seg] = round(ratio, 2)
        return km / PLAN_SPEED_KPH * 60 * mult, detail

    def _zone_wait(self, zid: str, now: datetime) -> tuple[float | None, bool]:
        z = self.zones.get(zid)
        if not z:
            return None, False
        fresh = now - z["at"] <= STALE_AFTER
        if z["occupied"] + z.get("held", 0) >= z["capacity"]:
            return float(z.get("expected_wait_min") or 15), fresh
        return 0.0, fresh

    def _best_zone(self, t: dict) -> str:
        best, best_wait = t["zone_id"], 1e9
        hub = ZONES.get(t["zone_id"], {}).get("hub")
        for zid in ZONES:
            if ZONES[zid].get("hub") != hub:
                continue
            z = self.zones.get(zid)
            if not z:
                continue
            w = 0 if z["occupied"] + z.get("held", 0) < z["capacity"] else z.get("expected_wait_min") or 15
            if w < best_wait:
                best, best_wait = zid, w
        return best

    def _health(self, vid: str, now: datetime) -> tuple[float, bool, list[str]]:
        v = self.vehicles.get(vid, {})
        ref = VEHICLES.get(vid, {})
        prof = PROFILES.get(ref.get("profile", ""), {})
        reasons: list[str] = []
        h, critical = 0.0, False
        hist = list(v.get("temp_hist", []))
        warn = prof.get("battery_temp_warn_c") or prof.get("engine_temp_warn_c")
        crit = prof.get("battery_temp_crit_c") or prof.get("engine_temp_crit_c")
        if hist and warn:
            hot = [x for x in hist if x[1] >= warn]
            if hot and (now - hot[0][0]) >= SUSTAIN_OPEN and len(hot) >= 2:
                h = max(h, 0.7)
                reasons.append("TEMP_SUSTAINED")
            if hist[-1][1] >= crit:
                h, critical = 1.0, True
                reasons.append("TEMP_CRITICAL")
        health = v.get("health") or {}
        vib = health.get("vibration_rms_g")
        if vib is not None and vib >= prof.get("vibration_warn_g", 99):
            h = max(h, 0.5 if not reasons else 0.9)
            reasons.append("VIBRATION")
        for f in health.get("fault_flags") or []:
            reasons.append(f"FAULT_{f}")
            h = max(h, 0.6)
            if str(f).startswith("C"):
                h, critical = 1.0, True
        ev = v.get("ev") or {}
        if ev.get("battery_temp_c") is not None and crit and ev["battery_temp_c"] >= crit:
            h, critical = 1.0, True
            if "TEMP_CRITICAL" not in reasons:
                reasons.append("TEMP_CRITICAL")
        return h, critical, reasons

    def _recompute(self, tid: str, now: datetime, trigger: dict, force: bool = False) -> list[Out]:
        t = self.trips[tid]
        if not t["plan"]:
            return []
        vid = t["vehicle_id"]
        ref = VEHICLES.get(vid, {})
        v = self.vehicles.get(vid, {})
        plan = t["plan"]
        km = float(plan["remaining_km"])
        missing: list[str] = []
        reasons: list[str] = []
        choice = t.get("choice") or {}

        # --- ETA
        extra_km = 0.0
        if choice.get("kind") == "alt_route":
            extra_km = t["alt_route"]["extra_km"]
            travel, cong_detail = self._travel_min(t, km + extra_km, avoid=t["alt_route"]["avoids"])
        elif choice.get("kind") == "reassign":
            travel, cong_detail = self._travel_min(t, km, free_flow=True)
        else:
            travel, cong_detail = self._travel_min(t, km)
        hazards_on_route = [h for h in TRIP_HOTSPOTS.get(tid, []) if h in self.hazards.active]
        if hazards_on_route and choice.get("kind") != "alt_route":
            travel *= 1.6  # crawling / blocked through the flooded low point
        zone_id = choice.get("zone") or t["zone_id"]
        wait, zone_fresh = self._zone_wait(zone_id, now)
        if wait is None:
            missing.append(f"zone:{zone_id}")
        handoff = choice.get("handoff_min", 0) if choice.get("kind") == "reassign" else 0
        charge_stop = 0.0
        if choice.get("kind") == "charge":
            charge_stop = self._charge_option(t, now, choice["station"])["added_min"] or 0.0
        service = float(plan["service_min"])
        if t["delivery_id"] in self.partners.safe_drop:  # customer chose safe-drop in the chat clone
            service = min(service, SAFE_DROP_SERVICE_MIN)
        eta_min = handoff + travel + (wait or 0) + service + charge_stop
        eta = now + timedelta(minutes=eta_min)
        slack = (plan["deadline"] - eta).total_seconds() / 60
        eta_lo = now + timedelta(minutes=eta_min - travel * 0.06)
        eta_hi = now + timedelta(minutes=eta_min + travel * 0.1)

        # --- components
        D = deadline_pressure(slack)
        if slack < 0:
            reasons.append("LATE")
        E: float | None = None
        arr_soc = None
        if ref.get("type") == "ev":
            evs = v.get("ev")
            if evs and now - evs["at"] <= STALE_AFTER * 2:
                arr_soc = arrival_soc(evs["usable_kwh"], evs["soc_pct"], km + extra_km, evs["kwh_per_km"])
                if choice.get("kind") == "charge":
                    arr_soc = max(arr_soc, RESERVE_PCT + 8)
                E = energy_deficit(arr_soc, RESERVE_PCT)
                # hysteresis: raise below reserve, clear only once 0.5 pp above it (no flapping at 9.9↔10.0)
                low = arr_soc < RESERVE_PCT or (t.get("low_reserve") and arr_soc < RESERVE_PCT + 0.5)
                t["low_reserve"] = low
                t["_arr_soc"] = arr_soc
                if low:
                    reasons.append("LOW_RESERVE")
            else:
                missing.append("vehicle.ev")
                E = 0.5
        C = 0.0
        confident_c = True
        for seg in t["route_segments"]:
            road = self.roads.get(seg)
            if road and not (choice.get("kind") == "alt_route" and seg == t["alt_route"]["avoids"]) \
                    and choice.get("kind") != "reassign":
                c, ok = congestion(road["mean_speed_kph"], road["baseline_speed_kph"], int(road["distinct_vehicles"]))
                if c > C:
                    C, confident_c = c, ok
        if hazards_on_route and choice.get("kind") != "alt_route":
            C = max(C, 0.85)
            reasons.append("WATERLOGGING_HAZARD")
        if C >= 0.4:
            reasons.append("ROAD_DELAY")
        if any((self.roads.get(sg) or {}).get("closed") for sg in t["route_segments"]) and choice.get("kind") not in ("alt_route", "reassign"):
            reasons.append("ROAD_CLOSED")
        L = loading_uncertainty(wait, zone_fresh)
        if wait and wait > 0:
            reasons.append("BAY_WAIT")
        if not zone_fresh and wait is not None:
            reasons.append("ZONE_STALE")
        weighted = sum(EVENT_WEIGHTS.get(k, 1) * sev for _, k, sev in v.get("driving", []))
        S = safety_patterns(weighted)
        if S >= 0.4:
            reasons.append("SAFETY_PATTERN")
        H, critical, h_reasons = self._health(vid, now)
        reasons.extend(h_reasons)

        res = score({"D": D, "H": H, "E": E, "C": C, "L": L, "S": S})
        provisional = bool(missing) or not confident_c

        candidates = self._candidates(t, now, km, wait or 0, service, plan["deadline"], eta_min) \
            if (res.R >= 35 or critical or slack < 5 or hazards_on_route) and choice.get("kind") is None else []

        t["version"] += 1
        gps = v.get("gps") or {}
        state = {
            "trip_id": tid, "delivery_id": t["delivery_id"], "vehicle_id": vid, "vehicle_type": ref.get("type"),
            "status": t["status"], "customer": t.get("customer"), "load": t.get("load"),
            "deadline": iso(plan["deadline"]), "eta": iso(eta), "eta_interval": [iso(eta_lo), iso(eta_hi)],
            "slack_min": round(slack, 1), "lateness_min": round(max(0.0, -slack), 1),
            "breakdown_min": {"handoff": handoff, "travel": round(travel, 1), "bay_wait": wait, "service": service,
                              "charge_stop": round(charge_stop, 1)},
            "remaining_km": round(km + extra_km, 2), "arrival_soc_pct": None if arr_soc is None else round(arr_soc, 1),
            "reserve_pct": RESERVE_PCT, "soc_pct": (v.get("ev") or {}).get("soc_pct"),
            "position": {"lat": gps.get("lat"), "lon": gps.get("lon"), "speed_kph": gps.get("speed_kph")},
            "zone_id": zone_id, "congestion_detail": cong_detail, "hazards_on_route": hazards_on_route,
            "risk": {"R": res.R, "band": "urgent" if critical else res.band,
                     "components": {k: (None if val is None else round(val, 3)) for k, val in res.components.items()},
                     "weights": {k: round(w, 3) for k, w in res.weights.items()}, "critical": critical},
            "reason_codes": sorted(set(reasons)), "candidates": candidates, "choice": choice or None,
            "last_action": t.get("last_action"), "customer_reschedule": t.get("customer_reschedule"),
            "state_version": t["version"], "feature_as_of": trigger["event_time"], "trigger_event": trigger["event_type"],
            "missing_inputs": missing, "freshness_status": "provisional" if provisional else "fresh",
            "model_or_rule_version": RULE_VERSION, "config_version": CONFIG_VERSION,
            "valid_until": iso(now + timedelta(seconds=60)), "requires_human_review": True,
            "partner_refs": list(self.partners.refs.get(tid, [])),
        }
        # First-Attempt Guard: will the first attempt fail (receiver closed, unacknowledged, cash, no safe-drop)?
        fa = first_attempt(t.get("receiver"), eta, eta_hi, max(0.0, -slack),
                           t["delivery_id"] in self.partners.safe_drop, bool(t.get("customer_reschedule")))
        if fa["risk"] is not None:
            t["fa_peak"] = max(t.get("fa_peak", 0.0), fa["risk"])
            fa["peak"] = t["fa_peak"]
            fa["avoided"] = t["fa_peak"] >= FIRST_ATTEMPT_FLAG and fa["status"] == "resolved"
            if fa["status"] == "flagged":
                state["reason_codes"] = sorted(set(state["reason_codes"]) | {"FIRST_ATTEMPT_RISK"})
        state["first_attempt"] = fa
        alert = self._lifecycle(t, now, res.R, critical, state)
        # change suppression: only emit when something a person or partner would act on changed, plus a heartbeat
        sig = (round(res.R), state["risk"]["band"], str(state.get("eta"))[:16], round(state.get("lateness_min") or 0),
               tuple(state.get("reason_codes") or ()), state.get("status"), repr(state.get("choice")),
               tuple((c["candidate_id"], c["feasible"], c.get("rank"), round(c.get("lateness_min") or 0)) for c in state.get("candidates") or ()),
               state.get("freshness_status"), len(state.get("partner_refs") or ()), (state.get("first_attempt") or {}).get("risk"),
               None if state.get("arrival_soc_pct") is None else round(state["arrival_soc_pct"]), tuple(state.get("missing_inputs") or ()))
        last = t.get("last_emit")
        if not force and alert is None and sig == t.get("last_sig") and last is not None and now - last < STATE_HEARTBEAT:
            t["version"] -= 1  # nothing emitted: the version a dispatcher sees stays valid
            self.counters["suppressed"] = self.counters.get("suppressed", 0) + 1
            return []
        t["last_sig"], t["last_emit"], t["last_eta"] = sig, now, eta
        outs: list[Out] = [("state.v1", vid, derived("trip.state", tid, state, parents=t["parents"],
                                                      run_id=trigger.get("run_id"), trace_id=trigger.get("trace_id"),
                                                      vehicle_id=vid, trip_id=tid, delivery_id=t["delivery_id"]))]
        if alert:
            outs.append(("alerts.v1", vid, derived(alert["event_type"], tid, alert["payload"], parents=t["parents"],
                                                   run_id=trigger.get("run_id"), trace_id=trigger.get("trace_id"),
                                                   vehicle_id=vid, trip_id=tid, delivery_id=t["delivery_id"])))
        # Charge Exchange: low-reserve EVs bid; the book clears by need (exchange.fill on workflow.v1)
        if t.get("low_reserve") and t.get("_arr_soc") is not None and t.get("status") == "en_route":
            self.exchange.bid(vid, tid, t["_arr_soc"], RESERVE_PCT, state.get("slack_min") or 0.0, now)
        else:
            self.exchange.withdraw(vid)
        for fill in self.exchange.clear(self.stations, now):
            outs.append(("workflow.v1", f"exchange:{fill['vehicle_id']}", derived(
                "exchange.fill", f"exchange:{fill['vehicle_id']}", fill, parents=t["parents"][-6:], run_id=trigger.get("run_id"),
                trace_id=trigger.get("trace_id"), vehicle_id=fill["vehicle_id"], trip_id=fill["trip_id"])))
        # stage F fan-out: which partner needs to hear about this state (workflow.v1, one consumer group per clone)
        faults = list((v.get("health") or {}).get("fault_flags") or [])
        for party, req in self.router.route({**state, "parents": t["parents"]}, ref.get("type"), faults):
            outs.append(("workflow.v1", f"{party}:{tid}", derived("partner.request", f"{party}:{tid}", {"party": party, **req},
                                                                  parents=t["parents"][-6:], run_id=trigger.get("run_id"),
                                                                  trace_id=trigger.get("trace_id"), vehicle_id=vid,
                                                                  trip_id=tid, delivery_id=t["delivery_id"])))
        return outs

    # ------------------------------------------------------------------ candidates
    def _charge_option(self, t: dict, now: datetime, sid: str) -> dict:
        st = self.stations.get(sid)
        ref = STATIONS[sid]
        if not st or now - st["at"] > STALE_AFTER:
            return {"added_min": None, "reason": "STATION_UNKNOWN"}
        if st.get("status", "online") != "online":
            return {"added_min": None, "reason": "STATION_OFFLINE"}
        trust = self.truth.assess(sid)
        if trust["ghost"]:
            return {"added_min": None, "reason": "CHARGER_UNRELIABLE", "trust": trust}
        free = st["total_ports"] - st["occupied_ports"]
        queue_wait = 0.0 if free > 0 else (st["queue_count"] + 1) * 7.0
        evs = self.vehicles.get(t["vehicle_id"], {}).get("ev") or {}
        need_kwh = max(4.0, ((RESERVE_PCT + 15) / 100) * evs.get("usable_kwh", 50))
        kw = st["effective_kw"] * (trust["delivered_ratio"] if trust["derated"] else 1.0)  # plan at what it really delivers
        mins = charge_minutes(need_kwh, kw)
        return {"added_min": ref["detour_min"] + queue_wait + mins, "queue_wait": queue_wait, "charge_min": mins,
                "added_kwh": need_kwh, "detour_km": ref["detour_km"], "trust": trust}

    def _candidates(self, t: dict, now: datetime, km: float, wait: float, service: float, deadline: datetime,
                    current_eta_min: float) -> list[dict]:
        vid = t["vehicle_id"]
        ref = VEHICLES.get(vid, {})
        evs = self.vehicles.get(vid, {}).get("ev")
        out: list[dict] = []

        def soc_after(extra: float, vehicle: str = vid) -> float | None:
            e = self.vehicles.get(vehicle, {}).get("ev")
            if VEHICLES.get(vehicle, {}).get("type") != "ev" or not e:
                return None
            return arrival_soc(e["usable_kwh"], e["soc_pct"], km + extra, e["kwh_per_km"])

        def mk(cid, label, eta_min, extra_km, wait_min, checks):
            failed = [c["code"] for c in checks if not c["ok"]]
            eta = now + timedelta(minutes=eta_min)
            late = (eta - deadline).total_seconds() / 60
            return {"candidate_id": cid, "label": label, "eta": iso(eta), "lateness_min": round(late, 1),
                    "extra_km": round(extra_km, 1), "wait_min": round(wait_min, 1), "feasible": not failed,
                    "rejected_reasons": failed, "constraint_checks": checks}

        def energy_check(extra, vehicle=vid):
            s = soc_after(extra, vehicle)
            return {"code": "RESERVE", "ok": s is None or s >= RESERVE_PCT,
                    "detail": "n/a (non-EV)" if s is None else f"arrival {s:.1f}% vs reserve {RESERVE_PCT:.0f}%"}

        # 1. continue / wait
        out.append(mk("wait", "Continue and wait", current_eta_min, 0, wait, [energy_check(0)]))
        # 2. alternate route
        alt = t["alt_route"]
        travel, _ = self._travel_min(t, km + alt["extra_km"], avoid=alt["avoids"])
        out.append(mk("alt_route", f"Alternate route avoiding {alt['avoids']}", travel + wait + service,
                      alt["extra_km"], wait, [energy_check(alt["extra_km"])]))
        # 3. alternate bay
        hub = ZONES.get(t["zone_id"], {}).get("hub")
        for zid, zref in ZONES.items():
            if zid == t["zone_id"] or zref.get("hub") != hub:  # alternate bays only at the same site
                continue
            zw, fresh = self._zone_wait(zid, now)
            travel0, _ = self._travel_min(t, km)
            checks = [energy_check(0),
                      {"code": "ZONE_FRESH", "ok": zw is not None and fresh, "detail": "occupancy feed fresh" if fresh else "stale/unknown"},
                      {"code": "VEHICLE_FIT", "ok": ref.get("length_m", 0) <= zref["max_vehicle_length_m"],
                       "detail": f"{ref.get('length_m')} m ≤ {zref['max_vehicle_length_m']} m"}]
            out.append(mk(f"alt_bay:{zid}", f"Use bay {zid}", travel0 + (zw or 0) + service, 0.3, zw or 0, checks))
        # 4. charging stops
        if ref.get("type") == "ev" and evs:
            for sid, sref in STATIONS.items():
                opt = self._charge_option(t, now, sid)
                reach = arrival_soc(evs["usable_kwh"], evs["soc_pct"], sref["detour_km"] + 2, evs["kwh_per_km"])
                checks = [{"code": "STATION_AVAILABLE", "ok": opt["added_min"] is not None, "detail": opt.get("reason", "fresh")},
                          {"code": "REACHABLE", "ok": reach >= RESERVE_PCT - 4, "detail": f"{reach:.1f}% at station"},
                          {"code": "CONNECTOR", "ok": sref["connector"] == "CCS2", "detail": sref["connector"]}]
                tr = opt.get("trust") or self.truth.assess(sid)
                if tr["observations"]:
                    checks.append({"code": "CHARGER_TRUSTED", "ok": not tr["ghost"],
                                   "detail": (f"ghost: last {tr['failures']} sessions failed ({tr['last_failure_reason'] or 'no power'})" if tr["ghost"]
                                              else f"reliability {tr['reliability_score']}/100" + (f", derated to {int(100 * tr['delivered_ratio'])}% power" if tr["derated"] else ""))})
                travel0, _ = self._travel_min(t, km)
                added = opt["added_min"] or 0
                qwait = opt.get("queue_wait") or 0
                label = f"Charge at {sref['name']}"
                slot = self.partners.slot(t["trip_id"], sid)
                if slot and slot["status"] == "confirmed":  # the CPO guaranteed a port: no queue
                    added, qwait, label = added - qwait, 0, label + " (slot confirmed)"
                    checks.append({"code": "CPO_SLOT", "ok": True, "detail": f"confirmed {slot.get('reservation_id') or ''}".strip()})
                elif slot and slot["status"] == "rejected":
                    checks.append({"code": "CPO_SLOT", "ok": False, "detail": f"CPO rejected: {slot.get('reason') or 'no port'}"})
                out.append(mk(f"charge:{sid}", label, travel0 + wait + service + added,
                              sref["detour_km"], wait + qwait, checks))
        # 5. reassignment to backups
        busy = {x["vehicle_id"] for x in self.trips.values() if x is not t and x["status"] != "completed"}
        here = (self.vehicles.get(vid, {}).get("gps") or {})
        here = (here.get("lat", ref.get("home", [0, 0])[0]), here.get("lon", ref.get("home", [0, 0])[1]))

        def dist(b: str) -> float:
            g = self.vehicles.get(b, {}).get("gps") or {}
            p = (g.get("lat", VEHICLES[b]["home"][0]), g.get("lon", VEHICLES[b]["home"][1]))
            return ((p[0] - here[0]) * 111) ** 2 + ((p[1] - here[1]) * 105) ** 2
        # consider 6 backups: idle first, same depot first, then nearest — nobody hands off across the city
        my_hub = ref.get("hub")
        pool = sorted((b for b in VEHICLES if b != vid),
                      key=lambda b: (b in busy, VEHICLES[b].get("hub") != my_hub, dist(b)))[:6]
        for bid in pool:
            bref = VEHICLES[bid]
            h, crit, hr = self._health(bid, now)
            bz = self._best_zone(t)
            bw, _ = self._zone_wait(bz, now)
            travel_b, _ = self._travel_min(t, km, free_flow=True)
            booked = self.partners.unavailable.get(bid)
            checks = [{"code": "AVAILABLE", "ok": bid not in busy and not booked,
                       "detail": f"booked by dealer ({booked['kind']})" if booked else "idle" if bid not in busy else "on another trip"},
                      {"code": "HEALTH_CLEAR", "ok": h < 0.5 and not crit, "detail": ",".join(hr) or "no anomalies"},
                      energy_check(0, bid),
                      {"code": "EV_DATA_FRESH", "ok": bref.get("type") != "ev" or bool(self.vehicles.get(bid, {}).get("ev")),
                       "detail": "telemetry present"}]
            out.append(mk(f"reassign:{bid}", f"Reassign to {bid} (handoff)",
                          BACKUP_HANDOFF_MIN + travel_b + (bw or 0) + service, 1.0, bw or 0, checks))
        # Domino View: what does each option cost the *other* deliveries? (tie-breaker after the delivery's own lateness)
        for c in out:
            c["cascade"] = self._cascade(t, c, now)
        feasible = sorted([c for c in out if c["feasible"]],
                          key=lambda c: (c["lateness_min"], c["cascade"]["minutes"], c["extra_km"] + c["wait_min"]))
        rejected = [c for c in out if not c["feasible"]]
        for i, c in enumerate(feasible):
            c["rank"] = i + 1
        return feasible + rejected

    def _cascade(self, t: dict, c: dict, now: datetime) -> dict:
        """Knock-on minutes this option pushes onto other active deliveries (and which ones)."""
        cid = c["candidate_id"]
        service = float((t.get("plan") or {}).get("service_min") or 5)
        eta = parse_time(c["eta"])
        hit: list[str] = []
        minutes = 0.0
        others = [x for x in self.trips.values() if x is not t and x["status"] != "completed" and x.get("last_eta")]
        if cid.startswith("alt_bay:"):
            zid = cid.split(":", 1)[1]
            for x in others:  # deliveries due at that bay within 30 min of our arrival queue behind us
                if x["zone_id"] == zid and abs((x["last_eta"] - eta).total_seconds()) <= 1800:
                    hit.append(x["delivery_id"])
                    minutes += service
        elif cid.startswith("charge:"):
            sid = cid.split(":", 1)[1]
            st = self.stations.get(sid) or {}
            if st and st.get("total_ports", 0) - st.get("occupied_ports", 0) <= 0:  # no free port: we push the queue
                opt = self._charge_option(t, now, sid)
                for x in others:
                    ch = x.get("choice") or {}
                    if ch.get("kind") == "charge" and ch.get("station") == sid:
                        hit.append(x["delivery_id"])
                        minutes += opt.get("charge_min") or 0
        elif cid.startswith("reassign:"):
            bid = cid.split(":", 1)[1]
            for x in others:  # a backup that is already committed would leave its own delivery behind
                if x["vehicle_id"] == bid:
                    hit.append(x["delivery_id"])
                    minutes += 30.0
        return {"minutes": round(minutes, 1), "affected": hit[:6],
                "note": "no knock-on for other deliveries" if not hit else f"pushes {len(hit)} other deliveries by ~{round(minutes)} min"}

    # ------------------------------------------------------------------ alert lifecycle (hysteresis)
    def _lifecycle(self, t: dict, now: datetime, r: float, critical: bool, state: dict) -> dict | None:
        a = t.get("alert")
        payload_base = {"score": r, "reason_codes": state["reason_codes"], "eta": state["eta"],
                        "lateness_min": state["lateness_min"], "band": state["risk"]["band"],
                        "top_candidate": next((c for c in state["candidates"] if c.get("rank") == 1), None)}
        if a is None or a["status"] == "resolved":
            if critical or r >= OPEN_THRESHOLD:
                pending = t.setdefault("pending_since", now)
                if critical or now - pending >= SUSTAIN_OPEN:
                    t.pop("pending_since", None)
                    n = (a or {}).get("n", 0) + 1
                    t["alert"] = {"alert_id": f"C-{t['delivery_id']}-{n}", "status": "open", "n": n, "opened": now,
                                  "band": state["risk"]["band"]}
                    return {"event_type": "alert.opened", "payload": {**payload_base, "alert_id": t["alert"]["alert_id"],
                                                                      "severity": "critical" if critical else state["risk"]["band"],
                                                                      "lifecycle_status": "open"}}
            else:
                t.pop("pending_since", None)
            return None
        # open alert
        if not critical and r < OPEN_THRESHOLD - 5:
            below = t.setdefault("below_since", now)
            if now - below >= SUSTAIN_RESOLVE or state.get("choice"):
                t.pop("below_since", None)
                a["status"] = "resolved"
                return {"event_type": "alert.resolved", "payload": {**payload_base, "alert_id": a["alert_id"],
                                                                    "lifecycle_status": "resolved"}}
            return None
        t.pop("below_since", None)
        if state["risk"]["band"] != a["band"]:
            a["band"] = state["risk"]["band"]
            return {"event_type": "alert.updated", "payload": {**payload_base, "alert_id": a["alert_id"],
                                                               "severity": "critical" if critical else a["band"],
                                                               "lifecycle_status": "open"}}
        return None
