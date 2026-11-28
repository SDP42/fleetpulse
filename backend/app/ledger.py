"""Tamper-evident audit ledger (hash chain).

Every consequential decision — dispatcher actions, automation outcomes, alert lifecycle, city hazards —
is appended with `hash = sha256(prev_hash ‖ canonical_json(entry))`. Editing or deleting any past entry
breaks every later hash, which `verify()` detects. A lightweight, dependency-free alternative to a
blockchain for multi-party evidence (shipper, carrier, insurer can all re-verify).
"""
from __future__ import annotations

import hashlib
import json
import threading
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select

from .db import SessionLocal
from .models import LedgerEntry

GENESIS = "0" * 64
_lock = threading.Lock()


def _digest(prev: str, body: dict[str, Any]) -> str:
    return hashlib.sha256((prev + json.dumps(body, sort_keys=True, default=str, separators=(",", ":"))).encode()).hexdigest()


def _body(e: LedgerEntry) -> dict[str, Any]:
    return {"seq": e.seq, "run_id": e.run_id, "kind": e.kind, "ref": e.ref, "actor": e.actor, "at": e.at, "payload": e.payload}


def append(run_id: str, kind: str, ref: str, payload: dict[str, Any], actor: str = "system") -> str:
    with _lock, SessionLocal() as s:
        last = s.scalar(select(LedgerEntry).order_by(LedgerEntry.seq.desc()).limit(1))
        prev = last.hash if last else GENESIS
        e = LedgerEntry(seq=(last.seq + 1) if last else 1, run_id=run_id, kind=kind, ref=str(ref)[:80], actor=actor[:40],
                        at=datetime.now(timezone.utc).isoformat(), payload=payload, prev_hash=prev, hash="")
        e.hash = _digest(prev, _body(e))
        s.add(e)
        s.commit()
        return e.hash


def verify() -> dict[str, Any]:
    with SessionLocal() as s:
        rows = s.scalars(select(LedgerEntry).order_by(LedgerEntry.seq)).all()
    prev = GENESIS
    for e in rows:
        if e.prev_hash != prev or _digest(prev, _body(e)) != e.hash:
            return {"valid": False, "entries": len(rows), "broken_at_seq": e.seq,
                    "detail": "hash chain mismatch — an entry was altered or removed"}
        prev = e.hash
    return {"valid": True, "entries": len(rows), "head": prev}


def entries(run_id: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
    with SessionLocal() as s:
        q = select(LedgerEntry).order_by(LedgerEntry.seq.desc()).limit(limit)
        if run_id:
            q = q.where(LedgerEntry.run_id == run_id)
        return [{**_body(e), "prev_hash": e.prev_hash, "hash": e.hash} for e in s.scalars(q)]
