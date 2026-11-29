"""Event envelope helpers shared by every stage."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from . import SCHEMA_VERSION

ENVELOPE_REQUIRED = ("schema_version", "event_id", "event_type", "event_time", "source", "entity_id", "payload")

INPUT_TYPES = {
    "vehicle.gps", "vehicle.health", "vehicle.ev", "driving.event",
    "delivery.plan", "delivery.status", "road.status", "zone.status",
    "charger.status", "charger.observed", "vehicle.impact", "vehicle.vision", "action.review", "weather.rain", "customer.reschedule", "weather.observation",
    "tide.observation",
}
from .partners import REPLIES as _PARTNER_REPLIES  # noqa: E402  partner.<party>.<verb> replies from sandbox clones

INPUT_TYPES |= set(_PARTNER_REPLIES)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_time(value: str) -> datetime:
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("timestamp must carry a timezone")
    return dt.astimezone(timezone.utc)


def derived(event_type: str, entity_id: str, payload: dict[str, Any], *, parents: list[str],
            run_id: str | None, trace_id: str | None, vehicle_id: str | None = None,
            trip_id: str | None = None, delivery_id: str | None = None) -> dict[str, Any]:
    """Build an output event that keeps lineage back to its inputs."""
    now = iso(utcnow())
    return {
        "schema_version": SCHEMA_VERSION,
        "event_id": f"{event_type.split('.')[0][:3].upper()}-{uuid.uuid4().hex[:12]}",
        "event_type": event_type,
        "event_time": now,
        "computed_at": now,
        "source": "condense.fleetpulse-processor",
        "run_id": run_id,
        "entity_id": entity_id,
        "vehicle_id": vehicle_id,
        "trip_id": trip_id,
        "delivery_id": delivery_id,
        "trace_id": trace_id,
        "parent_event_ids": parents[-40:],
        "payload": payload,
    }
