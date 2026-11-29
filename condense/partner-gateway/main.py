"""partner-gateway: Condense custom output connector. Consumes partner.request records on workflow.v1 (the processor's
stage F and pulse-city fan-out) and delivers each to the partner's HTTPS webhook. Webhooks come from env:
PARTNER_WEBHOOKS='{"insurer":"https://...","cpo":"https://..."}' or PARTNER_WEBHOOK_DEFAULT. With no webhook configured
it runs in dry-run mode and logs one line per delivery, so the sink is visible in Condense logs. Retries 3 times.

Every HEARTBEAT_S (20 s) it publishes a `pipeline.metrics` heartbeat on state.v1 (deliveries per party and status) so
the app's /flow canvas shows the sink as live and where it runs.

Env: KAFKA_BOOTSTRAP_SERVERS, KAFKA_USERNAME, KAFKA_PASSWORD, TOPIC_PREFIX, FP_RUNTIME (default condense).
"""
from __future__ import annotations

import json
import logging
import os
import sys
import time
import urllib.request
import uuid
from collections import Counter
from datetime import datetime, timezone

from confluent_kafka import Consumer, Producer

log = logging.getLogger("partner-gateway")
NAME, VERSION, HEARTBEAT_S = "partner-gateway", "1.0.1", 20.0

# Rulebook §07 "plan for reconnects": same client hardening as the transforms (bounded reconnect backoff, idempotent
# lz4 producer with retries), so a broker blip on the shared cluster never kills the connector.
CLIENT = {"reconnect.backoff.ms": 500, "reconnect.backoff.max.ms": 10000, "socket.keepalive.enable": True}
PRODUCER = {"enable.idempotence": True, "linger.ms": 50, "compression.type": "lz4", "retries": 10, "retry.backoff.ms": 300}


def env(*names, default=None):
    return next((os.environ[n] for n in names if os.environ.get(n)), default)


def route(raw: bytes | str, hooks: dict, default: str | None) -> tuple[str, str | None, dict] | None:
    """Pick (party, url, event) for a workflow.v1 record, or None if it is not a partner.request. url None = dry-run."""
    try:
        ev = json.loads(raw)
    except ValueError:
        return None
    if not isinstance(ev, dict) or ev.get("event_type") != "partner.request":
        return None
    party = (ev.get("payload") or {}).get("party") or "unknown"
    url = hooks.get(party) or default
    return party, (url if url and url.startswith("https://") else None), ev


def deliver(url: str, ev: dict) -> int:
    body = json.dumps(ev, separators=(",", ":")).encode()
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, data=body, method="POST", headers={
                "Content-Type": "application/json", "Idempotency-Key": ev.get("event_id", ""), "User-Agent": "fleetpulse-partner-gateway"})
            with urllib.request.urlopen(req, timeout=8) as r:
                return r.status
        except Exception as e:  # noqa: BLE001
            log.warning("delivery attempt %d failed: %s", attempt + 1, type(e).__name__)
            time.sleep(2 ** attempt)
    return 0


def heartbeat(runtime: str, totals: Counter, started: float, mode: str) -> dict:
    return {"schema_version": "1.0", "event_id": f"PM-{NAME}-{uuid.uuid4().hex[:8]}", "event_type": "pipeline.metrics",
            "event_time": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"), "clock": "wall", "entity_id": NAME,
            "source": f"{NAME}@{runtime}",
            "payload": {"transform": NAME, "kind": "output connector", "transform_version": VERSION, "runtime": runtime,
                        "mode": mode, "counters": dict(totals), "inputs": ["workflow.v1"], "outputs": [],
                        "uptime_s": round(time.time() - started, 1)}}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
    prefix = env("TOPIC_PREFIX", "FP_KAFKA_PREFIX", default="")
    hooks = json.loads(env("PARTNER_WEBHOOKS", default="{}"))
    default = env("PARTNER_WEBHOOK_DEFAULT")
    runtime = env("FP_RUNTIME", default="condense")
    mode = "webhook" if hooks or default else "dry-run"
    conf = {"bootstrap.servers": env("KAFKA_BOOTSTRAP_SERVERS", "FP_KAFKA_BOOTSTRAP"),
            "security.protocol": env("KAFKA_SECURITY_PROTOCOL", default="SASL_PLAINTEXT")}
    if conf["security.protocol"].startswith("SASL"):
        conf.update({"sasl.mechanism": env("KAFKA_SASL_MECHANISM", default="SCRAM-SHA-512"),
                     "sasl.username": env("KAFKA_USERNAME", "FP_KAFKA_USERNAME"), "sasl.password": env("KAFKA_PASSWORD", "FP_KAFKA_PASSWORD")})
    topic, state_topic = prefix + "workflow.v1", prefix + "state.v1"
    log.info("starting: bootstrap=%s topic=%s mode=%s parties=%s runtime=%s", conf["bootstrap.servers"], topic, mode, sorted(hooks), runtime)
    on_err = {"error_cb": lambda e: log.error("kafka error: %s", e)}
    c = Consumer({**conf, **CLIENT, **on_err, "group.id": f"{prefix}partner-gateway-v1", "auto.offset.reset": "latest",
                  "enable.auto.commit": True, "session.timeout.ms": 30000})
    prod = Producer({**conf, **CLIENT, **PRODUCER, **on_err})
    c.subscribe([topic])
    sent, totals, started, last, next_beat = Counter(), Counter(), time.time(), time.time(), 0.0
    while True:
        m = c.poll(1.0)
        if m is not None and m.error():
            log.warning("consumer error: %s", m.error())  # transient broker errors: librdkafka reconnects by itself
        elif m is not None:
            r = route(m.value(), hooks, default)
            if r:
                party, url, ev = r
                status = deliver(url, ev) if url else "dry-run"
                sent[f"{party}:{status}"] += 1
                totals[f"{party}:{status}"] += 1
                log.info("deliver party=%s event=%s trip=%s status=%s", party, ev.get("event_id"), ev.get("trip_id"), status)
        now = time.time()
        if now >= next_beat:
            try:
                prod.produce(state_topic, key=NAME, value=json.dumps(heartbeat(runtime, totals, started, mode), separators=(",", ":")))
            except BufferError:
                log.warning("producer queue full, heartbeat skipped")
            prod.poll(0)
            next_beat = now + HEARTBEAT_S
        if now - last > 60:
            log.info("deliveries last minute: %s", dict(sent))
            sent.clear()
            last = now


if __name__ == "__main__":
    main()
