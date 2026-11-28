"""fleetpulse-notary engine: tamper-evident sealing of every decision-bearing record, inside the stream.

Consumes `alerts.v1` and `workflow.v1`. Each record becomes a leaf: SHA-256 of its canonical JSON (sorted keys, no
whitespace). Every SEAL_N leaves, or SEAL_S seconds with at least one leaf pending, the transform seals a checkpoint:

  ledger.checkpoint → state.v1
    leaves: [{event_id, topic, leaf}]   (in arrival order)
    merkle_root                          (pairwise SHA-256, last node duplicated on odd levels)
    prev_hash                            (hash of the previous checkpoint: checkpoints form a chain)
    hash = SHA-256(seq | merkle_root | prev_hash | count)

Anyone holding the same records can recompute the root. If an alert or partner request is edited, dropped or
reordered after Condense saw it, the root and every later hash stop matching.
"""
from __future__ import annotations

import hashlib
import json
import time
import uuid
from collections import Counter, deque
from datetime import datetime, timezone
from typing import Any

from . import VERSION

CONFIG_VERSION = "notary-2026-11-29.1"
SEAL_N = 20
SEAL_S = 15.0
METRICS_S = 5.0
GENESIS = "0" * 64
NOT_SEALED = ("pipeline.metrics", "ledger.checkpoint", "trip.state", "quality.scorecard")  # telemetry about the pipeline, not decisions


def canonical(ev: Any) -> bytes:
    return json.dumps(ev, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str).encode()


def sha(b: bytes | str) -> str:
    return hashlib.sha256(b.encode() if isinstance(b, str) else b).hexdigest()


def merkle_root(leaves: list[str]) -> str:
    if not leaves:
        return GENESIS
    level = list(leaves)
    while len(level) > 1:
        if len(level) % 2:
            level.append(level[-1])
        level = [sha(level[i] + level[i + 1]) for i in range(0, len(level), 2)]
    return level[0]


def checkpoint_hash(seq: int, root: str, prev: str, count: int) -> str:
    return sha(f"{seq}|{root}|{prev}|{count}")


def _now_iso(wall: float | None = None) -> str:
    return datetime.fromtimestamp(wall or time.time(), timezone.utc).isoformat().replace("+00:00", "Z")


class NotaryProcessor:
    def __init__(self, runtime: str = "kafka-runner") -> None:
        self.runtime = runtime
        self.started = time.time()
        self.instance = uuid.uuid4().hex[:6]
        self.pending: list[dict[str, str]] = []
        self.first_pending_at: float | None = None
        self.prev = GENESIS
        self.seq = 0
        self.last_metrics = 0.0
        self.counters: Counter = Counter()
        self.seen: deque = deque(maxlen=20000)
        self._seen_set: set[str] = set()
        self.ms: deque = deque(maxlen=2000)

    def handle(self, ev: dict[str, Any], topic: str | None = None, wall: float | None = None) -> list[tuple[str, str, dict]]:
        t0 = time.perf_counter()
        wall = wall or time.time()
        et = str(ev.get("event_type", "")) if isinstance(ev, dict) else ""
        if not et or et in NOT_SEALED:
            self.counters["ignored"] += 1
            return []
        eid = str(ev.get("event_id") or "")
        if not eid or eid in self._seen_set:  # at-least-once delivery: seal each record once
            self.counters["duplicates" if eid else "no_id"] += 1
            return []
        if len(self.seen) == self.seen.maxlen:
            self._seen_set.discard(self.seen[0])
        self.seen.append(eid)
        self._seen_set.add(eid)
        topic = topic or ("workflow.v1" if et.startswith(("partner.", "workflow.", "action.", "command.")) else "alerts.v1")
        self.pending.append({"event_id": eid, "topic": topic, "event_type": et, "leaf": sha(canonical(ev)), "run_id": str(ev.get("run_id") or "")})
        self.first_pending_at = self.first_pending_at or wall
        self.counters["leaves"] += 1
        outs = []
        if len(self.pending) >= SEAL_N:
            outs.append(self.seal(wall))
        self.ms.append((time.perf_counter() - t0) * 1000)
        return outs

    def tick(self, wall: float | None = None) -> list[tuple[str, str, dict]]:
        wall = wall or time.time()
        outs = []
        if self.pending and self.first_pending_at and wall - self.first_pending_at >= SEAL_S:
            outs.append(self.seal(wall))
        if wall - self.last_metrics >= METRICS_S:
            self.last_metrics = wall
            outs.append(("state.v1", "pipeline", self.metrics(wall)))
        return outs

    def seal(self, wall: float | None = None) -> tuple[str, str, dict]:
        wall = wall or time.time()
        self.seq += 1
        leaves, self.pending, self.first_pending_at = self.pending, [], None
        root = merkle_root([x["leaf"] for x in leaves])
        h = checkpoint_hash(self.seq, root, self.prev, len(leaves))
        payload = {"seq": self.seq, "count": len(leaves), "merkle_root": root, "prev_hash": self.prev, "hash": h,
                   "leaves": leaves, "sealed_by": f"fleetpulse-notary@{self.runtime}", "instance": self.instance,
                   "algorithm": "sha256 canonical-json; merkle pairwise, duplicate last on odd levels"}
        self.prev = h
        self.counters["checkpoints"] += 1
        run_ids = {x["run_id"] for x in leaves if x["run_id"]}
        return ("state.v1", "ledger", {"schema_version": "1.0", "event_id": f"LC-{self.instance}-{self.seq}", "event_type": "ledger.checkpoint",
                                       "event_time": _now_iso(wall), "entity_id": "fleetpulse-notary",
                                       "run_id": next(iter(run_ids)) if len(run_ids) == 1 else None,
                                       "source": f"fleetpulse-notary@{self.runtime}", "payload": payload})

    def metrics(self, wall: float | None = None) -> dict[str, Any]:
        wall = wall or time.time()
        xs = sorted(self.ms)
        p95 = round(xs[min(len(xs) - 1, int(0.95 * len(xs)))], 3) if xs else None
        return {"schema_version": "1.0", "event_id": f"PM-fleetpulse-notary-{uuid.uuid4().hex[:8]}", "event_type": "pipeline.metrics",
                "event_time": _now_iso(wall), "clock": "wall", "entity_id": "fleetpulse-notary",
                "source": f"fleetpulse-notary@{self.runtime}",
                "payload": {"transform": "fleetpulse-notary", "transform_version": VERSION, "config_version": CONFIG_VERSION,
                            "runtime": self.runtime, "counters": dict(self.counters), "p95_ms": p95, "chain_head": self.prev,
                            "inputs": ["alerts.v1", "workflow.v1"], "outputs": ["state.v1"], "uptime_s": round(wall - self.started, 1)}}
