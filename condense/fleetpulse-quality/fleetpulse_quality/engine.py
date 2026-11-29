"""fleetpulse-quality engine: transport-agnostic, same pattern as the other transforms (ADR-002).

Consumes the dead-letter topic (`rejected.v1`) and the main transform's `pipeline.metrics` (on `state.v1`) and emits:

  quality.scorecard  → state.v1   every 10 s: overall reject rate, per-source reject counts and reason mix, a 0-100
                                   health score per source (100 = no rejects in the window), drift flags.
  quality.drift      → alerts.v1  the first time a source fails with an error code it never failed with before, or
                                   starts sending a payload shape (set of keys) never seen in a rejection before.
                                   Schema drift is the classic silent killer of stream pipelines: catch it at once.

Dead-letter records never carry payload bodies (stage B sanitises them), so this transform sees identifiers, error
codes and key names only.
"""
from __future__ import annotations

import time
import uuid
from collections import Counter, deque
from datetime import datetime, timezone
from typing import Any

from . import VERSION

CONFIG_VERSION = "quality-2026-11-29.1"
SCORECARD_S = 10.0
METRICS_S = 5.0
WINDOW_S = 300.0  # health score looks at the last five minutes


def _now_iso(wall: float | None = None) -> str:
    return datetime.fromtimestamp(wall or time.time(), timezone.utc).isoformat().replace("+00:00", "Z")


class QualityProcessor:
    def __init__(self, runtime: str = "kafka-runner") -> None:
        self.runtime = runtime
        self.started = time.time()
        self.instance = uuid.uuid4().hex[:6]
        self.last_card = 0.0
        self.last_metrics = 0.0
        self.counters: Counter = Counter()
        self.by_source: dict[str, Counter] = {}
        self.recent: deque = deque(maxlen=5000)  # (wall, source, code)
        self.codes_seen: dict[str, set[str]] = {}
        self.shapes_seen: dict[str, set[tuple[str, ...]]] = {}
        self.drifts: list[dict[str, Any]] = []
        self.inputs_total = 0  # stage A "in" from the main transform's own metrics
        self.inputs_runtime: str | None = None
        self.seq = 0
        self.ms: deque = deque(maxlen=2000)

    # ------------------------------------------------------------------ inputs
    def handle(self, ev: dict[str, Any], wall: float | None = None) -> list[tuple[str, str, dict[str, Any]]]:
        t0 = time.perf_counter()
        wall = wall or time.time()
        et = ev.get("event_type") if isinstance(ev, dict) else None
        outs: list[tuple[str, str, dict[str, Any]]] = []
        if et == "pipeline.metrics":
            pl = ev.get("payload") or {}
            if pl.get("transform") == "fleetpulse-processor":
                self.inputs_total = int(((pl.get("stages") or {}).get("A") or {}).get("in") or 0)
                self.inputs_runtime = pl.get("runtime")
                self.counters["metrics_seen"] += 1
        elif et == "rejected":
            self.counters["rejected_seen"] += 1
            src = str(ev.get("source_event_type") or "unparseable")
            code = str(ev.get("error_code") or "UNKNOWN")
            shape = tuple(sorted(ev.get("payload_keys") or []))
            self.by_source.setdefault(src, Counter())[code] += 1
            self.recent.append((wall, src, code))
            seen_codes = self.codes_seen.setdefault(src, set())
            seen_shapes = self.shapes_seen.setdefault(src, set())
            kind = None
            if code not in seen_codes:
                kind = "new_error_code" if seen_codes else "first_failure"
            elif shape and shape not in seen_shapes and seen_shapes:
                kind = "new_payload_shape"
            seen_codes.add(code)
            if shape:
                seen_shapes.add(shape)
            if kind:
                outs.append(self._drift(ev, src, code, shape, kind, wall))
        else:
            self.counters["ignored"] += 1
        self.ms.append((time.perf_counter() - t0) * 1000)
        return outs

    def _drift(self, ev: dict, src: str, code: str, shape: tuple[str, ...], kind: str, wall: float) -> tuple[str, str, dict]:
        self.counters["drift_alerts"] += 1
        severity = "high" if kind == "new_error_code" else "monitor"
        text = {"first_failure": f"{src} rejected for the first time ({code})",
                "new_error_code": f"{src} started failing with a new error: {code}",
                "new_payload_shape": f"{src} is arriving with a payload shape never seen before"}[kind]
        d = {"drift_id": f"DRIFT-{uuid.uuid4().hex[:8]}", "source_event_type": src, "error_code": code, "kind": kind,
             "severity": severity, "summary": text, "payload_keys": list(shape), "reason": ev.get("reason"),
             "sample_event_id": ev.get("source_event_id"), "at": _now_iso(wall)}
        self.drifts = (self.drifts + [d])[-50:]
        out = {"schema_version": "1.0", "event_id": f"QD-{uuid.uuid4().hex[:12]}", "event_type": "quality.drift",
               "event_time": _now_iso(wall), "entity_id": src, "run_id": ev.get("run_id"),
               "source": f"fleetpulse-quality@{self.runtime}", "parent_event_ids": [ev.get("source_event_id")] if ev.get("source_event_id") else [],
               "payload": d}
        return ("alerts.v1", src, out)

    # ------------------------------------------------------------------ time-driven outputs
    def tick(self, wall: float | None = None) -> list[tuple[str, str, dict[str, Any]]]:
        wall = wall or time.time()
        outs = []
        if wall - self.last_card >= SCORECARD_S:
            self.last_card = wall
            outs.append(("state.v1", "quality", self.scorecard(wall)))
        if wall - self.last_metrics >= METRICS_S:
            self.last_metrics = wall
            outs.append(("state.v1", "pipeline", self.metrics(wall)))
        return outs

    def scorecard(self, wall: float | None = None) -> dict[str, Any]:
        wall = wall or time.time()
        self.seq += 1
        window = [(s, c) for t, s, c in self.recent if wall - t <= WINDOW_S]
        win_by_src = Counter(s for s, _ in window)
        total_rej = sum(sum(c.values()) for c in self.by_source.values())
        sources = []
        for src, codes in sorted(self.by_source.items(), key=lambda kv: -sum(kv[1].values())):
            n = win_by_src.get(src, 0)
            sources.append({"source_event_type": src, "rejected_total": sum(codes.values()), "rejected_window": n,
                            "reasons": dict(codes.most_common()),
                            # health: 100 with no recent rejects, falling by 8 points per reject in the window, floor 0
                            "health": max(0, 100 - 8 * n),
                            "drifting": any(d["source_event_type"] == src and wall - datetime.fromisoformat(d["at"].replace("Z", "+00:00")).timestamp() <= WINDOW_S for d in self.drifts)})
        rate = (total_rej / self.inputs_total) if self.inputs_total else None
        overall = max(0, min(100, round(100 - (rate or 0) * 1000))) if rate is not None else None
        payload = {"seq": self.seq, "window_s": WINDOW_S, "inputs_total": self.inputs_total, "inputs_runtime": self.inputs_runtime,
                   "rejected_total": total_rej, "reject_rate": round(rate, 5) if rate is not None else None,
                   "overall_health": overall, "sources": sources, "recent_drift": self.drifts[-8:],
                   "transform": "fleetpulse-quality", "runtime": self.runtime}
        return {"schema_version": "1.0", "event_id": f"QS-{self.instance}-{self.seq}", "event_type": "quality.scorecard",
                "event_time": _now_iso(wall), "entity_id": "fleetpulse-quality", "source": f"fleetpulse-quality@{self.runtime}",
                "payload": payload}

    def metrics(self, wall: float | None = None) -> dict[str, Any]:
        wall = wall or time.time()
        xs = sorted(self.ms)
        p95 = round(xs[min(len(xs) - 1, int(0.95 * len(xs)))], 3) if xs else None
        return {"schema_version": "1.0", "event_id": f"PM-fleetpulse-quality-{uuid.uuid4().hex[:8]}", "event_type": "pipeline.metrics",
                "event_time": _now_iso(wall), "clock": "wall", "entity_id": "fleetpulse-quality",
                "source": f"fleetpulse-quality@{self.runtime}",
                "payload": {"transform": "fleetpulse-quality", "transform_version": VERSION, "config_version": CONFIG_VERSION,
                            "runtime": self.runtime, "counters": dict(self.counters), "p95_ms": p95,
                            "inputs": ["rejected.v1", "state.v1"], "outputs": ["state.v1", "alerts.v1"],
                            "uptime_s": round(wall - self.started, 1)}}
