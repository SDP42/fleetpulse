"""partner-gateway: Condense custom output connector. Consumes partner.request records on workflow.v1 (the processor's
stage F and pulse-city fan-out) and delivers each to the partner's HTTPS webhook. Webhooks come from env:
PARTNER_WEBHOOKS='{"insurer":"https://...","cpo":"https://..."}' or PARTNER_WEBHOOK_DEFAULT. With no webhook configured
it runs in dry-run mode and logs one line per delivery, so the sink is visible in Condense logs. Retries 3 times.

Env: KAFKA_BOOTSTRAP_SERVERS, KAFKA_USERNAME, KAFKA_PASSWORD, TOPIC_PREFIX.
"""
from __future__ import annotations

import json
import logging
import os
import sys
import time
import urllib.request
from collections import Counter

from confluent_kafka import Consumer

log = logging.getLogger("partner-gateway")


def env(*names, default=None):
    return next((os.environ[n] for n in names if os.environ.get(n)), default)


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


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
    prefix = env("TOPIC_PREFIX", "FP_KAFKA_PREFIX", default="")
    hooks = json.loads(env("PARTNER_WEBHOOKS", default="{}"))
    default = env("PARTNER_WEBHOOK_DEFAULT")
    conf = {"bootstrap.servers": env("KAFKA_BOOTSTRAP_SERVERS", "FP_KAFKA_BOOTSTRAP"),
            "security.protocol": env("KAFKA_SECURITY_PROTOCOL", default="SASL_PLAINTEXT"),
            "group.id": f"{prefix}partner-gateway-v1", "auto.offset.reset": "latest", "enable.auto.commit": True}
    if conf["security.protocol"].startswith("SASL"):
        conf.update({"sasl.mechanism": env("KAFKA_SASL_MECHANISM", default="SCRAM-SHA-512"),
                     "sasl.username": env("KAFKA_USERNAME", "FP_KAFKA_USERNAME"), "sasl.password": env("KAFKA_PASSWORD", "FP_KAFKA_PASSWORD")})
    topic = prefix + "workflow.v1"
    log.info("starting: bootstrap=%s topic=%s webhooks=%s", conf["bootstrap.servers"], topic, sorted(hooks) or ("default" if default else "dry-run"))
    c = Consumer({**conf, "error_cb": lambda e: log.error("kafka error: %s", e)})
    c.subscribe([topic])
    sent, last = Counter(), time.time()
    while True:
        m = c.poll(1.0)
        if m is not None and not m.error():
            try:
                ev = json.loads(m.value())
            except ValueError:
                continue
            if ev.get("event_type") != "partner.request":
                continue
            party = (ev.get("payload") or {}).get("party", "unknown")
            url = hooks.get(party) or default
            status = deliver(url, ev) if url else "dry-run"
            sent[f"{party}:{status}"] += 1
            log.info("deliver party=%s event=%s trip=%s status=%s", party, ev.get("event_id"), ev.get("trip_id"), status)
        if time.time() - last > 60:
            log.info("deliveries last minute: %s", dict(sent))
            sent.clear()
            last = time.time()


if __name__ == "__main__":
    main()
