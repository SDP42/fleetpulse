"""Kafka bridge (FP_MODE=kafka): produce inputs to Condense, consume the transform's outputs.

    generator / app commands ──► <prefix>raw.*  ──►  Condense transform (fleetpulse-processor)
                                                            │
    projector ◄── consumer thread ◄── <prefix>state.v1 · alerts.v1 · rejected.v1

The consumer runs in a thread (confluent-kafka is blocking) and hands records to the asyncio loop. Offsets are
committed after the projector has stored them. Reconnects and retries are left to librdkafka with backoff, as the
shared cluster has no availability guarantee (rules §7).
"""
from __future__ import annotations

import asyncio
import json
import time
import logging
import threading
from typing import Any

from confluent_kafka import Consumer, Producer

from .config import settings

log = logging.getLogger("fleetpulse.kafka")
OUTPUTS = ("state.v1", "alerts.v1", "rejected.v1", "workflow.v1")


def base_conf() -> dict[str, Any]:
    conf = {"bootstrap.servers": settings.kafka_bootstrap, "security.protocol": settings.kafka_security_protocol,
            "reconnect.backoff.ms": 500, "reconnect.backoff.max.ms": 10000}
    if settings.kafka_security_protocol.startswith("SASL"):
        conf.update({"sasl.mechanism": settings.kafka_sasl_mechanism, "sasl.username": settings.kafka_username,
                     "sasl.password": settings.kafka_password})
    return conf


class Bridge:
    def __init__(self) -> None:
        self.producer: Producer | None = None
        self.thread: threading.Thread | None = None
        self.stop = threading.Event()
        self.stats = {"produced": 0, "consumed": 0, "errors": 0, "last_error": None, "connected": False}

    # -------------------------------------------------------------- produce
    def produce(self, topic_suffix: str, key: str, event: dict[str, Any]) -> None:
        if self.producer is None:
            self.producer = Producer({**base_conf(), "enable.idempotence": True, "linger.ms": 20, "retries": 10,
                                      "retry.backoff.ms": 300, "compression.type": "lz4"})

        def done(err, _msg):
            if err:
                self.stats["errors"] += 1
                self.stats["last_error"] = str(err)
            else:
                self.stats["connected"] = True

        self.producer.produce(settings.kafka_prefix + topic_suffix, key=key.encode(),
                              value=json.dumps(event, default=str).encode(), on_delivery=done)
        self.producer.poll(0)
        self.stats["produced"] += 1

    # -------------------------------------------------------------- consume
    def start_consumer(self, loop: asyncio.AbstractEventLoop, run_id_of) -> None:
        if self.thread and self.thread.is_alive():
            return

        def run() -> None:
            from . import projector
            from confluent_kafka import OFFSET_END, TopicPartition
            c = Consumer({**base_conf(), "group.id": f"{settings.kafka_prefix}app-state-v1", "enable.auto.commit": False,
                          "auto.offset.reset": "latest"})
            # Direct partition assignment at the live end: no group rebalance, so an app restart resumes instantly.
            parts = []
            for t in OUTPUTS:
                md = c.list_topics(settings.kafka_prefix + t, timeout=10)
                for pid in md.topics[settings.kafka_prefix + t].partitions:
                    parts.append(TopicPartition(settings.kafka_prefix + t, pid, OFFSET_END))
            c.assign(parts)
            log.info("consuming %s (%d partitions, assigned at end)", OUTPUTS, len(parts))
            while not self.stop.is_set():
                msgs = c.consume(num_messages=100, timeout=1.0)
                for m in msgs:
                    if m.error():
                        self.stats["errors"] += 1
                        self.stats["last_error"] = str(m.error())
                        continue
                    self.stats["connected"] = True
                    try:
                        ev = json.loads(m.value())
                    except (TypeError, ValueError):
                        continue
                    topic = m.topic().removeprefix(settings.kafka_prefix)
                    if topic == "workflow.v1" and ev.get("event_type") != "partner.request":
                        continue  # the app's own automation records; only the transform's fan-out is projected
                    run_id = ev.get("run_id") or run_id_of()
                    fut = asyncio.run_coroutine_threadsafe(projector.project(run_id, topic, ev, "group " + settings.kafka_prefix + "app-state-v1"), loop)
                    try:
                        fut.result(timeout=10)
                        self.stats["consumed"] += 1
                        self.stats["last_consumed_at"] = time.time()
                    except Exception as e:  # keep consuming; the record is logged in stats
                        self.stats["errors"] += 1
                        self.stats["last_error"] = f"projector: {type(e).__name__}"
                if msgs:  # report real progress so the group's lag in X-Ray / the Condense UI is true (restart still starts at the live end)
                    try:
                        c.commit(asynchronous=True)
                    except Exception:
                        pass
            c.close()

        self.thread = threading.Thread(target=run, name="kafka-consumer", daemon=True)
        self.thread.start()

    def close(self) -> None:
        self.stop.set()
        if self.producer:
            self.producer.flush(5)


bridge = Bridge()


def emit(topic_suffix: str, key: str, event: dict[str, Any]) -> None:
    """Publish an app-side event (workflow decisions, ML scores) when running against Kafka; no-op locally."""
    if settings.mode == "kafka":
        try:
            bridge.produce(topic_suffix, key, event)
        except Exception as e:  # never let telemetry publishing break the request path
            bridge.stats["errors"] += 1
            bridge.stats["last_error"] = f"emit {topic_suffix}: {type(e).__name__}"
