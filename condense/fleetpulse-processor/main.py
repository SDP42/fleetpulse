"""FleetPulse processor — Kafka runner (the Condense custom transform entrypoint).

Consumes the three raw input topics, runs stages A–F (`fleetpulse_processor.engine.Processor`) and produces to
the state / alerts / rejected output topics. Offsets are committed only after the outputs are flushed, so a crash
re-delivers input (duplicates are suppressed by the processor's event-id dedupe).

Configuration (environment variables; Condense injects these at deploy time):
  KAFKA_BOOTSTRAP_SERVERS | FP_KAFKA_BOOTSTRAP
  KAFKA_SECURITY_PROTOCOL | FP_KAFKA_SECURITY_PROTOCOL   (default SASL_PLAINTEXT)
  KAFKA_SASL_MECHANISM    | FP_KAFKA_SASL_MECHANISM      (default SCRAM-SHA-512)
  KAFKA_USERNAME          | FP_KAFKA_USERNAME
  KAFKA_PASSWORD          | FP_KAFKA_PASSWORD
  TOPIC_PREFIX            | FP_KAFKA_PREFIX              (e.g. outliers_)
  INPUT_TOPICS            optional comma list overriding the default input topics
  CONSUMER_GROUP          (default <prefix>processor-v1)
"""
from __future__ import annotations

import json
import logging
import os
import signal
import sys
import time

from confluent_kafka import Consumer, KafkaException, Producer

from fleetpulse_processor.engine import Processor

log = logging.getLogger("fleetpulse.processor")
INPUTS = ("raw.vehicle.v1", "raw.ops.v1", "raw.infra.v1", "raw.context.v1")


def env(*names: str, default: str | None = None) -> str | None:
    for n in names:
        if os.environ.get(n):
            return os.environ[n]
    return default


def kafka_conf() -> dict:
    conf = {"bootstrap.servers": env("KAFKA_BOOTSTRAP_SERVERS", "FP_KAFKA_BOOTSTRAP"),
            "security.protocol": env("KAFKA_SECURITY_PROTOCOL", "FP_KAFKA_SECURITY_PROTOCOL", default="SASL_PLAINTEXT")}
    if conf["security.protocol"].startswith("SASL"):
        conf.update({"sasl.mechanism": env("KAFKA_SASL_MECHANISM", "FP_KAFKA_SASL_MECHANISM", default="SCRAM-SHA-512"),
                     "sasl.username": env("KAFKA_USERNAME", "FP_KAFKA_USERNAME"),
                     "sasl.password": env("KAFKA_PASSWORD", "FP_KAFKA_PASSWORD")})
    return conf


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)  # Condense log viewer shows stdout
    prefix = env("TOPIC_PREFIX", "FP_KAFKA_PREFIX", default="")
    base = kafka_conf()
    log.info("starting: bootstrap=%s protocol=%s prefix=%r runtime=%s", base.get("bootstrap.servers"),
             base.get("security.protocol"), prefix, os.environ.get("FP_RUNTIME", "unset"))  # never logs the password
    base["error_cb"] = lambda err: log.error("kafka error: %s", err)  # connection / auth failures visible in Condense logs
    consumer = Consumer({**base, "group.id": env("CONSUMER_GROUP", default=f"{prefix}processor-v1"),
                         "enable.auto.commit": False, "auto.offset.reset": "latest",
                         "reconnect.backoff.ms": 500, "reconnect.backoff.max.ms": 10000})
    producer = Producer({**base, "enable.idempotence": True, "linger.ms": 20, "compression.type": "lz4",
                         "retries": 10, "retry.backoff.ms": 300})
    override = env("INPUT_TOPICS", "KAFKA_INPUT_TOPICS")  # optional: topics as entered on the Condense node
    names = [t.strip() for t in override.split(",") if t.strip()] if override else list(INPUTS)
    consumer.subscribe([t if prefix and t.startswith(prefix) else prefix + t for t in names])
    proc = Processor()
    running = True

    def stop(*_):
        nonlocal running
        running = False

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    log.info("processor started: %s → state/alerts/rejected (prefix %r)", INPUTS, prefix)
    last_log = time.time()
    while running:
        msgs = consumer.consume(num_messages=200, timeout=1.0)
        pm = proc.metrics_due()  # pipeline.metrics every 5 s, also while idle: proves the transform is alive
        if pm:
            producer.produce(prefix + pm[0], key=pm[1].encode(), value=json.dumps(pm[2], default=str).encode())
            producer.poll(0)
        if not msgs:
            continue
        batch = []
        for m in msgs:
            if m.error():
                log.warning("consume error: %s", m.error())
                continue
            try:
                raw = json.loads(m.value())
            except (ValueError, TypeError):
                raw = {"_unparseable": True}
            if isinstance(raw, dict):
                raw.setdefault("ingested_at", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
            batch.append(raw)
        # one stage-E pass per poll: each affected trip is recomputed once per batch, not once per event
        for topic, key, out in proc.handle_batch(batch):
            producer.produce(prefix + topic, key=str(key).encode(), value=json.dumps(out, default=str).encode())
        producer.poll(0)
        if producer.flush(10) == 0:  # outputs durable → commit inputs
            try:
                consumer.commit(asynchronous=False)
            except KafkaException as e:
                log.warning("commit failed (will re-deliver): %s", e)
        if time.time() - last_log > 15:
            log.info("counters %s", proc.counters)
            last_log = time.time()
    consumer.close()
    producer.flush(10)


if __name__ == "__main__":
    sys.exit(main())
