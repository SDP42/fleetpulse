"""Stage B — validate and normalize. Invalid events become sanitized dead letters."""
from __future__ import annotations

from typing import Any

from .partners import REPLIES as PARTNER_REPLIES
from .contracts import ENVELOPE_REQUIRED, INPUT_TYPES, iso, parse_time, utcnow


class Rejected(Exception):
    def __init__(self, code: str, reason: str):
        super().__init__(reason)
        self.code = code
        self.reason = reason


def _num(p: dict, key: str, lo: float | None = None, hi: float | None = None, *, required: bool = True):
    v = p.get(key)
    if v is None:
        if required:
            raise Rejected("MISSING_FIELD", f"payload.{key} is required")
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise Rejected("BAD_TYPE", f"payload.{key} must be a number")
    if lo is not None and v < lo or hi is not None and v > hi:
        raise Rejected("OUT_OF_RANGE", f"payload.{key}={v} outside [{lo},{hi}]")
    return float(v)


# Field rules per event type: (field, lo, hi, required)
RULES: dict[str, list[tuple[str, float | None, float | None, bool]]] = {
    "vehicle.gps": [("lat", -90, 90, True), ("lon", -180, 180, True), ("speed_kph", 0, 250, True)],
    "vehicle.health": [("engine_temp_c", -40, 200, False), ("rpm", 0, 9000, False),
                       ("vibration_rms_g", 0, 20, False), ("aux_voltage_v", 0, 60, False)],
    "vehicle.ev": [("soc_pct", 0, 100, True), ("usable_kwh", 0.1, 500, True),
                   ("battery_temp_c", -40, 120, False), ("kwh_per_km", 0.01, 5, True)],
    "driving.event": [("severity", 0, 1, True)],
    "delivery.plan": [("remaining_km", 0, 2000, True), ("service_min", 0, 600, True)],
    "road.status": [("mean_speed_kph", 0, 250, True), ("baseline_speed_kph", 0.1, 250, True),
                    ("distinct_vehicles", 0, 10_000, True)],
    "zone.status": [("capacity", 0, 1000, True), ("occupied", 0, 1000, True), ("expected_wait_min", 0, 600, False)],
    "weather.rain": [("rain_mm_h", 0, 500, True)],
    "weather.observation": [("temperature_c", -50, 65, False), ("apparent_c", -60, 75, False), ("rain_mm_h", 0, 500, False),
                            ("pm2_5", 0, 2000, False), ("us_aqi", 0, 1000, False), ("wind_kmh", 0, 300, False)],
    "vehicle.vision": [("confidence", 0, 1, True)],
    "vehicle.impact": [("g_peak", 0, 50, True)],
    "charger.observed": [("kw_rated", 0, 1000, False), ("kw_delivered", 0, 1000, False), ("wait_min", 0, 600, False)],
    "charger.status": [("total_ports", 0, 100, True), ("occupied_ports", 0, 100, True),
                       ("queue_count", 0, 100, True), ("effective_kw", 0.1, 1000, True)],
}


# Service area for third-party probes (Mumbai Metropolitan Region, generous box)
REGION = {"lat": (18.85, 19.40), "lon": (72.70, 73.20)}


def adapt_telematics(raw: dict[str, Any]) -> dict[str, Any]:
    """Stage B adapter for Condense's prebuilt Data Simulator (Telematics): its own schema
    ({vehicleId, timestamp, location{lat,lon}, speed, rpm, engineTemp, ...}) becomes our envelope.
    Inside the service area it is an anonymised probe fix (vehicle.gps, PROBE-<id>) that the crowd-sensing
    logic can use; outside it, the probe is dead-lettered with OUT_OF_REGION (geofence). Nothing is relocated."""
    from datetime import datetime, timezone
    vid = str(raw.get("vehicleId"))
    loc = raw.get("location") or {}
    try:
        ts = datetime.fromtimestamp(float(raw.get("timestamp")), timezone.utc)
    except (TypeError, ValueError, OverflowError):
        raise Rejected("BAD_TIME", "telematics timestamp must be epoch seconds") from None
    lat, lon = loc.get("lat"), loc.get("lon")
    env = {"schema_version": "1.0", "event_id": f"TLM-{vid}-{int(ts.timestamp())}", "event_type": "vehicle.gps",
           "event_time": iso(ts), "source": "condense-data-simulator:telematics", "entity_id": f"PROBE-{vid}",
           "vehicle_id": f"PROBE-{vid}", "payload": {"lat": lat, "lon": lon, "speed_kph": raw.get("speed"),
                                                      "probe": "third-party telematics (Condense Data Simulator)",
                                                      "rpm": raw.get("rpm"), "engine_temp_c": raw.get("engineTemp")}}
    if not all(isinstance(v, (int, float)) for v in (lat, lon)):
        raise Rejected("MISSING_FIELD", "telematics location.lat/lon required")
    if not (REGION["lat"][0] <= lat <= REGION["lat"][1] and REGION["lon"][0] <= lon <= REGION["lon"][1]):
        e = Rejected("OUT_OF_REGION", f"probe at ({lat:.3f}, {lon:.3f}) is outside the Mumbai service area")
        e.normalized = env  # keep identifiers for the dead letter
        raise e
    return env


def validate(raw: Any) -> dict[str, Any]:
    """Return a normalized copy of the event or raise Rejected."""
    if not isinstance(raw, dict):
        raise Rejected("NOT_OBJECT", "event must be a JSON object")
    if "schema_version" not in raw and "vehicleId" in raw and "location" in raw:
        raw = adapt_telematics(raw)  # prebuilt Condense connector → our envelope
    for k in ENVELOPE_REQUIRED:
        if raw.get(k) in (None, ""):
            raise Rejected("MISSING_ENVELOPE", f"{k} is required")
    if str(raw["schema_version"]).split(".")[0] != "1":
        raise Rejected("UNKNOWN_VERSION", f"schema_version {raw['schema_version']} quarantined")
    et = raw["event_type"]
    if et not in INPUT_TYPES:
        raise Rejected("UNKNOWN_TYPE", f"event_type {et} not accepted")
    try:
        event_time = parse_time(str(raw["event_time"]))
    except Exception:
        raise Rejected("BAD_TIME", "event_time must be RFC 3339 with timezone") from None
    p = raw["payload"]
    if not isinstance(p, dict):
        raise Rejected("BAD_PAYLOAD", "payload must be an object")
    for field, lo, hi, req in RULES.get(et, []):
        _num(p, field, lo, hi, required=req)
    if et == "zone.status" and p["occupied"] + p.get("held", 0) > p["capacity"] + 0.5:
        raise Rejected("OVER_CAPACITY", "occupied + held exceeds capacity")
    if et == "charger.observed" and p.get("outcome") not in ("session_started", "failed"):
        raise Rejected("BAD_ENUM", "charger.observed outcome must be session_started or failed")
    if et == "charger.status" and p["occupied_ports"] > p["total_ports"]:
        raise Rejected("OVER_CAPACITY", "occupied_ports exceeds total_ports")
    if et == "customer.reschedule":
        if not p.get("delivery_id") or not p.get("new_deadline"):
            raise Rejected("MISSING_FIELD", "customer.reschedule needs delivery_id and new_deadline")
        try:
            parse_time(str(p["new_deadline"]))
        except Exception:
            raise Rejected("BAD_TIME", "new_deadline must be RFC 3339 with timezone") from None
    if et in PARTNER_REPLIES:
        missing = [f for f in PARTNER_REPLIES[et] if p.get(f) in (None, "")]
        if missing:
            raise Rejected("MISSING_FIELD", f"{et} needs {', '.join(missing)}")
    if et == "driving.event" and p.get("kind") not in ("harsh_brake", "harsh_accel", "overspeed"):
        raise Rejected("BAD_ENUM", "driving.event kind invalid")
    out = dict(raw)
    out["event_time"] = iso(event_time)
    out.setdefault("ingested_at", iso(utcnow()))
    out.setdefault("trace_id", raw["event_id"])
    return out


def dead_letter(raw: Any, err: Rejected) -> dict[str, Any]:
    """Sanitized rejection record: keep identifiers, never copy the payload body."""
    src = raw if isinstance(raw, dict) else {}
    src = getattr(err, "normalized", None) or src
    return {
        "event_type": "rejected",
        "source_event_id": src.get("event_id"),
        "source_event_type": src.get("event_type"),
        "entity_id": src.get("entity_id"),
        "run_id": src.get("run_id"),
        "error_code": err.code,
        "reason": err.reason,
        "payload_keys": sorted(src.get("payload", {}).keys()) if isinstance(src.get("payload"), dict) else [],
        "rejected_at": iso(utcnow()),
    }
