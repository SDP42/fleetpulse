"""Per-stage pipeline metrics, measured inside the transform and published as `pipeline.metrics` on state.v1.

The numbers the X-Ray page shows come from here, i.e. from the code running in Condense, not from the backend.
Stages C (enrich) and D (window/correlate) run in one pass over the event (`Processor._apply`), so they are timed
together and reported with `timed_with`, rather than pretending to a split we do not measure.
"""
from __future__ import annotations

import os
import time
import uuid
from collections import Counter, deque
from datetime import datetime, timezone
from typing import Any

STAGES = {"A": "ingest", "B": "validate", "C": "enrich", "D": "window/correlate", "E": "risk/constraints", "F": "route"}
INTERVAL_S = 5.0


def _pct(xs: list[float], q: float) -> float | None:
    if not xs:
        return None
    s = sorted(xs)
    return round(s[min(len(s) - 1, int(q * len(s)))], 3)


class StageMeter:
    def __init__(self, transform: str = "fleetpulse-processor", runtime: str | None = None) -> None:
        self.transform = transform
        # Set FP_RUNTIME=condense in the Condense deployment; the X-Ray and status pill show it verbatim.
        self.runtime = runtime or os.environ.get("FP_RUNTIME", "kafka-runner")
        self.instance = uuid.uuid4().hex[:6]
        self.started = time.time()
        self.counts = {k: Counter() for k in STAGES}  # cumulative in/out per stage
        self.ms: dict[str, deque] = {k: deque(maxlen=2000) for k in STAGES}
        self.rejected = Counter()
        self.out_topics = Counter()
        self.seq = 0
        self.last_emit = 0.0
        self._win = Counter()

    def count(self, stage: str, kind: str, n: int = 1) -> None:
        self.counts[stage][kind] += n
        if stage == "A" and kind == "in":
            self._win["in"] += n

    def time(self, stage: str, ms: float) -> None:
        self.ms[stage].append(ms)

    def reject(self, code: str) -> None:
        self.rejected[code] += 1

    def routed(self, topic: str) -> None:
        self.out_topics[topic] += 1
        self._win["out"] += 1

    def due(self, wall: float | None = None) -> bool:
        return (wall or time.time()) - self.last_emit >= INTERVAL_S

    def snapshot(self, version: str, config_version: str, wall: float | None = None) -> dict[str, Any]:
        wall = wall or time.time()
        window = max(0.001, wall - (self.last_emit or self.started))
        stages = {}
        for k, name in STAGES.items():
            xs = list(self.ms["C" if k == "D" else k])
            stages[k] = {"name": name, "in": self.counts[k]["in"], "out": self.counts[k]["out"],
                         "p50_ms": _pct(xs, 0.50), "p95_ms": _pct(xs, 0.95)}
        stages["D"]["timed_with"] = "C"
        self.seq += 1
        payload = {
            "transform": self.transform, "transform_version": version, "config_version": config_version,
            "runtime": self.runtime, "instance": self.instance, "uptime_s": round(wall - self.started, 1),
            "window_s": round(window, 2), "in_per_s": round(self._win["in"] / window, 2),
            "out_per_s": round(self._win["out"] / window, 2), "stages": stages,
            "rejected_by_reason": dict(self.rejected), "out_by_topic": dict(self.out_topics), "seq": self.seq,
        }
        self.last_emit = wall
        self._win.clear()
        now = datetime.fromtimestamp(wall, timezone.utc).isoformat().replace("+00:00", "Z")
        return {"schema_version": "1.0", "event_id": f"PM-{self.transform}-{self.instance}-{self.seq}",
                "event_type": "pipeline.metrics", "event_time": now, "clock": "wall", "entity_id": self.transform,
                "source": f"{self.transform}@{self.runtime}", "payload": payload}
