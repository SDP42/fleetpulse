"""pipeline.metrics is produced by the transform itself, with per-stage counts that add up."""
from datetime import datetime

from fleetpulse_generator.scenario import IST, build_s1, malformed_samples
from fleetpulse_processor.engine import Processor

START = datetime(2026, 11, 28, 10, 0, tzinfo=IST)


def test_metrics_counts_and_reasons():
    p = Processor()
    p.meter.runtime = "test"
    evs = [ev for t, ev in build_s1(start=START) if t < 120]
    for ev in evs:
        p.handle(ev)
    for bad in malformed_samples("S1-test"):
        p.handle(bad)
    p.handle(evs[0])  # duplicate
    topic, key, ev = p.metrics_due()
    assert (topic, key, ev["event_type"]) == ("state.v1", "pipeline", "pipeline.metrics")
    s = ev["payload"]["stages"]
    assert s["A"]["in"] == len(evs) + len(malformed_samples("S1-test")) + 1
    assert s["B"]["out"] == p.counters["processed"]
    assert s["A"]["in"] - s["B"]["out"] == sum(ev["payload"]["rejected_by_reason"].values())
    assert ev["payload"]["rejected_by_reason"]["DUPLICATE"] == 1
    routed = ev["payload"]["out_by_topic"]
    assert s["F"]["out"] == sum(routed.values())  # stage F routes outputs and dead letters alike
    assert s["E"]["p95_ms"] is not None and s["D"]["timed_with"] == "C"
    assert ev["payload"]["runtime"] == "test" and ev["payload"]["config_version"]
    assert p.metrics_due() is None  # next one only after 5 s
