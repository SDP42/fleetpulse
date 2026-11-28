"""fleetpulse-notary: Kafka runner (the Condense custom transform entrypoint). Merkle-sealed, hash-chained checkpoints over every alert and workflow record.

Configuration (environment variables, set on the Condense application):
  KAFKA_BOOTSTRAP_SERVERS | FP_KAFKA_BOOTSTRAP
  KAFKA_SECURITY_PROTOCOL | FP_KAFKA_SECURITY_PROTOCOL   (default SASL_PLAINTEXT)
  KAFKA_SASL_MECHANISM    | FP_KAFKA_SASL_MECHANISM      (default SCRAM-SHA-512)
  KAFKA_USERNAME          | FP_KAFKA_USERNAME
  KAFKA_PASSWORD          | FP_KAFKA_PASSWORD
  TOPIC_PREFIX            | FP_KAFKA_PREFIX              (e.g. outliers_)
  INPUT_TOPICS            optional comma list overriding the default inputs (alerts.v1, workflow.v1)
  CONSUMER_GROUP          (default <prefix>notary-v1)
  FP_RUNTIME              condense on the Condense deployment (shown verbatim in pipeline.metrics)
"""
from __future__ import annotations

import json
import logging
import os
import signal
import sys
import time

from confluent_kafka import Consumer, KafkaException, Producer

from fleetpulse_notary.engine import NotaryProcessor

log = logging.getLogger("fleetpulse-notary")
INPUTS = ('alerts.v1', 'workflow.v1')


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


def topics(prefix: str) -> list[str]:
    override = env("INPUT_TOPICS", "KAFKA_INPUT_TOPICS")
    names = [t.strip() for t in override.split(",") if t.strip()] if override else list(INPUTS)
    return [t if t.startswith(prefix) else prefix + t for t in names]


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
    prefix = env("TOPIC_PREFIX", "FP_KAFKA_PREFIX", default="")
    base = kafka_conf()
    subs = topics(prefix)
    log.info("starting: bootstrap=%s prefix=%r inputs=%s runtime=%s", base.get("bootstrap.servers"), prefix, subs,
             os.environ.get("FP_RUNTIME", "unset"))  # never logs the password
    base["error_cb"] = lambda err: log.error("kafka error: %s", err)
    consumer = Consumer({**base, "group.id": env("CONSUMER_GROUP", default=f"{prefix}notary-v1"),
                         "enable.auto.commit": False, "auto.offset.reset": "latest",
                         "reconnect.backoff.ms": 500, "reconnect.backoff.max.ms": 10000})
    producer = Producer({**base, "enable.idempotence": True, "linger.ms": 20, "compression.type": "lz4",
                         "retries": 10, "retry.backoff.ms": 300})
    consumer.subscribe(subs)
    proc = NotaryProcessor(runtime=env("FP_RUNTIME", default="kafka-runner"))
    running = True

    def stop(*_):
        nonlocal running
        running = False

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    last_log = time.time()

    def send(outs):
        for topic, key, out in outs:
            producer.produce(prefix + topic, key=str(key).encode(), value=json.dumps(out, default=str).encode())
        producer.poll(0)

    while running:
        msgs = consumer.consume(num_messages=200, timeout=1.0)
        send(proc.tick())  # time-driven outputs (scorecards / seals / metrics) also while idle
        if not msgs:
            continue
        for m in msgs:
            if m.error():
                log.warning("consume error: %s", m.error())
                continue
            try:
                ev = json.loads(m.value())
            except (ValueError, TypeError):
                continue
            if not isinstance(ev, dict):
                continue
            topic = m.topic()[len(prefix):] if prefix and m.topic().startswith(prefix) else m.topic()
            send(proc.handle(ev, topic=topic))
        if producer.flush(10) == 0:  # outputs durable, then commit inputs
            try:
                consumer.commit(asynchronous=False)
            except KafkaException as e:
                log.warning("commit failed (will re-deliver): %s", e)
        if time.time() - last_log > 15:
            log.info("counters %s", dict(proc.counters))
            last_log = time.time()
    consumer.close()
    producer.flush(10)


if __name__ == "__main__":
    sys.exit(main())
