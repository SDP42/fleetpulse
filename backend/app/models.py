"""Persistence (engineering spec p.20): append-only evidence, versioned projections, audit, change cursor."""
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Float, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


class EventLog(Base):
    """Every input and derived event the app has seen. (run_id, event_id) is unique → idempotent replays."""

    __tablename__ = "event_log"
    __table_args__ = (UniqueConstraint("run_id", "event_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[str] = mapped_column(String(32), index=True)
    event_id: Mapped[str] = mapped_column(String(64))
    topic: Mapped[str] = mapped_column(String(64), index=True)
    event_type: Mapped[str] = mapped_column(String(48), index=True)
    entity_id: Mapped[str | None] = mapped_column(String(48), index=True)
    vehicle_id: Mapped[str | None] = mapped_column(String(32), index=True)
    trip_id: Mapped[str | None] = mapped_column(String(32), index=True)
    trace_id: Mapped[str | None] = mapped_column(String(64), index=True)
    event_time: Mapped[str] = mapped_column(String(40), index=True)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    payload: Mapped[dict] = mapped_column(JSON)


class Projection(Base):
    """Latest state per entity. Older versions never overwrite newer ones."""

    __tablename__ = "projection"
    __table_args__ = (UniqueConstraint("run_id", "kind", "entity_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[str] = mapped_column(String(32), index=True)
    kind: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[str] = mapped_column(String(48))
    version: Mapped[int] = mapped_column(Integer, default=0)
    as_of: Mapped[str] = mapped_column(String(40))
    payload: Mapped[dict] = mapped_column(JSON)


class Alert(Base):
    __tablename__ = "alert"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[str] = mapped_column(String(32), index=True)
    alert_id: Mapped[str] = mapped_column(String(48), index=True)
    trip_id: Mapped[str] = mapped_column(String(32), index=True)
    status: Mapped[str] = mapped_column(String(16))
    severity: Mapped[str] = mapped_column(String(16))
    score: Mapped[float] = mapped_column(Float)
    opened_at: Mapped[str] = mapped_column(String(40))
    updated_at: Mapped[str] = mapped_column(String(40))
    payload: Mapped[dict] = mapped_column(JSON)


class Action(Base):
    """Dispatcher commands. request_id makes retries idempotent; status walks requested→accepted→applied."""

    __tablename__ = "action"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[str] = mapped_column(String(32), index=True)
    request_id: Mapped[str] = mapped_column(String(64), unique=True)
    trip_id: Mapped[str] = mapped_column(String(32), index=True)
    action_type: Mapped[str] = mapped_column(String(32))
    candidate_id: Mapped[str | None] = mapped_column(String(48))
    expected_version: Mapped[int | None] = mapped_column(Integer)
    actor_alias: Mapped[str] = mapped_column(String(32))
    note: Mapped[str | None] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class Outbox(Base):
    """Transactional outbox: commands are published to raw.ops after the DB commit."""

    __tablename__ = "outbox"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    topic: Mapped[str] = mapped_column(String(64))
    key: Mapped[str] = mapped_column(String(48))
    payload: Mapped[dict] = mapped_column(JSON)
    sent: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class AutomationRun(Base):
    """One automation decision: what fired, at which tier, and what happened to it."""

    __tablename__ = "automation_run"
    __table_args__ = (UniqueConstraint("run_id", "dedupe_key"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[str] = mapped_column(String(32), index=True)
    rule: Mapped[str] = mapped_column(String(48), index=True)
    tier: Mapped[str] = mapped_column(String(24))
    escalated_by: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(24), index=True)  # executed|undo_window|pending_approval|approved|rejected|undone|expired
    target: Mapped[str] = mapped_column(String(48))
    summary: Mapped[str] = mapped_column(String(300))
    dedupe_key: Mapped[str] = mapped_column(String(120))
    payload: Mapped[dict] = mapped_column(JSON)
    execute_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    decided_by: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class TripChange(Base):
    """Explained change between two consecutive trip states."""

    __tablename__ = "trip_change"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[str] = mapped_column(String(32), index=True)
    trip_id: Mapped[str] = mapped_column(String(32), index=True)
    to_version: Mapped[int] = mapped_column(Integer)
    at: Mapped[str] = mapped_column(String(40))
    sentence: Mapped[str] = mapped_column(String(600))
    payload: Mapped[dict] = mapped_column(JSON)


class LedgerEntry(Base):
    """Append-only, hash-chained audit record. hash = sha256(prev_hash + canonical JSON of the entry)."""

    __tablename__ = "ledger"
    seq: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[str] = mapped_column(String(32), index=True)
    kind: Mapped[str] = mapped_column(String(40))
    ref: Mapped[str] = mapped_column(String(80))
    actor: Mapped[str] = mapped_column(String(40))
    at: Mapped[str] = mapped_column(String(40))
    payload: Mapped[dict] = mapped_column(JSON)
    prev_hash: Mapped[str] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64), unique=True)


class BayHold(Base):
    """A reservation of one loading bay over a half-open UTC interval [start, end)."""

    __tablename__ = "bay_hold"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[str] = mapped_column(String(32), index=True)
    request_id: Mapped[str] = mapped_column(String(64), unique=True)
    zone_id: Mapped[str] = mapped_column(String(16), index=True)
    trip_id: Mapped[str | None] = mapped_column(String(32))
    start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    end: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(16))  # held | converted | released | expired
    actor: Mapped[str] = mapped_column(String(32))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class CloneItem(Base):
    """One card on a sandbox clone's board (VoltGrid reservation, ServiceBay job, ShieldSure claim…), keyed by subject."""

    __tablename__ = "clone_item"
    __table_args__ = (UniqueConstraint("run_id", "clone", "subject"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[str] = mapped_column(String(32), index=True)
    clone: Mapped[str] = mapped_column(String(24), index=True)
    subject: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(24), default="new")
    request_event_id: Mapped[str] = mapped_column(String(64))
    via: Mapped[str] = mapped_column(String(64))
    payload: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)


class CloneAction(Base):
    """A clone's reply (idempotent by request_id); the reply itself travels as partner.<party>.<verb> on raw.ops."""

    __tablename__ = "clone_action"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    request_id: Mapped[str] = mapped_column(String(64), unique=True)
    run_id: Mapped[str] = mapped_column(String(32), index=True)
    clone: Mapped[str] = mapped_column(String(24), index=True)
    subject: Mapped[str] = mapped_column(String(64))
    verb: Mapped[str] = mapped_column(String(32))
    event_id: Mapped[str] = mapped_column(String(64))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc)
