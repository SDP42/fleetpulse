"""Honest pipeline status: is the decision really coming from Condense right now?

Three states (UI-UX-SPEC §6), decided from what the consumer actually received:
  live      transform output consumed ≤ 10 s ago (label says Condense only if the transform reports runtime=condense)
  degraded  outputs 10–60 s old, or the transform's consumer lag > 1,000
  failover  nothing for > 60 s (or never): the in-process runner (same processor code) keeps the screens live

Kafka admin reads (end offsets, consumer-group lag) are read-only and cached for 5 s so the shared cluster is not polled hard.
"""
from __future__ import annotations

import threading
import time
from typing import Any

from .config import settings
from . import projector

LIVE_S, DEGRADED_S, LAG_LIMIT = 10, 60, 1000
TOPICS = ("raw.vehicle.v1", "raw.ops.v1", "raw.infra.v1", "raw.context.v1", "state.v1", "alerts.v1", "workflow.v1",
          "ml.v1", "rejected.v1")
_cache: dict[str, Any] = {"at": 0.0, "data": None}
_lock = threading.Lock()


def kafka_snapshot(max_age: float = 5.0) -> dict[str, Any] | None:
    """Per-topic end offsets and per-group lag for our prefix. None outside kafka mode; {'error': ...} if unreachable."""
    if settings.mode != "kafka":
        return None
    with _lock:
        if _cache["data"] is not None and time.time() - _cache["at"] < max_age:
            return _cache["data"]
        data = _read_kafka()
        _cache.update(at=time.time(), data=data)
        return data


def _read_kafka() -> dict[str, Any]:
    from confluent_kafka import Consumer, ConsumerGroupTopicPartitions, TopicPartition
    from confluent_kafka.admin import AdminClient
    from .kafka_bridge import base_conf
    P = settings.kafka_prefix
    t0 = time.time()
    try:
        c = Consumer({**base_conf(), "group.id": f"{P}status-probe-v1", "enable.auto.commit": False})
        md = c.list_topics(timeout=5)
        topics, ends = {}, {}
        for t in TOPICS:
            meta = md.topics.get(P + t)
            if not meta:
                continue
            parts = {}
            for pid in meta.partitions:
                _lo, hi = c.get_watermark_offsets(TopicPartition(P + t, pid), timeout=5)
                parts[pid] = hi
                ends[(P + t, pid)] = hi
            topics[t] = {"partitions": len(parts), "end_offset": sum(parts.values())}
        c.close()
        admin = AdminClient(base_conf())
        listed = admin.list_consumer_groups(request_timeout=5).result()
        names = sorted(g.group_id for g in listed.valid if g.group_id.startswith(P) and "status-probe" not in g.group_id
                       and "probe" not in g.group_id)
        groups = []
        desc = admin.describe_consumer_groups(names, request_timeout=5) if names else {}
        for g in names:
            try:
                offs = admin.list_consumer_group_offsets([ConsumerGroupTopicPartitions(g)], request_timeout=5)[g].result()
                lag, per_topic = 0, {}
                for tp in offs.topic_partitions:
                    if tp.offset < 0 or (tp.topic, tp.partition) not in ends:
                        continue
                    lg = max(0, ends[(tp.topic, tp.partition)] - tp.offset)
                    lag += lg
                    k = tp.topic.removeprefix(P)
                    per_topic[k] = per_topic.get(k, 0) + lg
                d = desc[g].result()
                groups.append({"group": g, "state": str(d.state).split(".")[-1].lower(), "members": len(d.members),
                               "lag": lag, "lag_by_topic": per_topic})
            except Exception as e:  # one unreadable group must not hide the rest
                groups.append({"group": g, "error": type(e).__name__})
        return {"prefix": P, "topics": topics, "groups": groups, "read_ms": round((time.time() - t0) * 1000)}
    except Exception as e:
        return {"prefix": P, "error": f"{type(e).__name__}: {str(e)[:160]}"}


def status() -> dict[str, Any]:
    if settings.mode != "kafka":
        return {"state": "local", "label": "Local pipeline", "reason": "FP_MODE=local: processor runs in-process"}
    from .kafka_bridge import bridge
    st = bridge.stats
    now = time.time()
    age = now - st["last_consumed_at"] if st.get("last_consumed_at") else None
    rt_seen = {rt: now - t for rt, t in projector.pipeline["received_at"].items() if rt != "in-process"}
    runtime = min(rt_seen, key=rt_seen.get) if rt_seen else None
    if now - _cache["at"] > 5 and not _lock.locked():  # refresh lag in the background; never block the request
        threading.Thread(target=kafka_snapshot, daemon=True).start()
    snap = _cache["data"] or {}
    proc = next((g for g in snap.get("groups", []) if g.get("group") == f"{settings.kafka_prefix}processor-v1"), None)
    # count only the processor's current inputs: stale commits from older versions on other topics are not lag
    inputs = ("raw.vehicle.v1", "raw.ops.v1", "raw.infra.v1", "raw.context.v1")
    lag = sum((proc.get("lag_by_topic") or {}).get(t, 0) for t in inputs) if proc and "lag_by_topic" in proc else None
    where = "Condense" if runtime == "condense" else "Kafka"
    base = {"age_s": None if age is None else round(age, 1), "runtime": runtime, "processor_lag": lag,
            "processor_members": proc.get("members") if proc else None, "produced": st.get("produced"),
            "consumed": st.get("consumed"), "errors": st.get("errors"), "prefix": settings.kafka_prefix}
    if age is not None and age <= LIVE_S and (lag is None or lag <= LAG_LIMIT):
        label = f"{where} · live" if runtime else "Kafka · live"
        return {**base, "state": "live", "label": label,
                "reason": f"transform output consumed {age:.0f} s ago" + ("" if runtime == "condense" else
                          f" (transform runtime: {runtime or 'unknown'}, not reporting runtime=condense)")}
    if age is not None and age <= DEGRADED_S:
        why = f"outputs {age:.0f} s old" if age > LIVE_S else f"transform lag {lag:,} records"
        return {**base, "state": "degraded", "label": f"{where} · degraded", "reason": why}
    if proc and proc.get("members") == 0:
        why = "no transform is consuming the raw topics (processor group has no members)"
    elif not st.get("connected"):
        why = "shared cluster unreachable"
    else:
        why = f"no transform output for {age:.0f} s" if age is not None else "no transform output received yet"
    return {**base, "state": "failover", "label": "Local failover",
            "reason": why + "; the same processor code runs in-process (rules §07 resilience)"}


def live() -> dict[str, Any]:
    rt = projector.pipeline
    now = time.time()
    return {"status": status(), "metrics": rt["latest"],
            "metrics_by_runtime": {k: {**v, "received_s_ago": round(now - rt["received_at"][k], 1)}
                                   for k, v in rt["by_runtime"].items()},
            "kafka": kafka_snapshot()}
