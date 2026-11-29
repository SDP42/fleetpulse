"""fleetpulse-quality and fleetpulse-notary engines: drift detection, scorecards, Merkle sealing, tamper evidence."""
import copy

from fleetpulse_notary.engine import GENESIS, NotaryProcessor, canonical, checkpoint_hash, merkle_root, sha
from fleetpulse_quality.engine import QualityProcessor


def rej(src="vehicle.gps", code="MISSING_FIELD", keys=("lat", "lon")):
    return {"event_type": "rejected", "source_event_id": f"E-{src}-{code}", "source_event_type": src, "error_code": code,
            "reason": "x", "payload_keys": list(keys), "run_id": "S1-T"}


def test_quality_flags_first_failure_new_code_and_new_shape_once():
    q = QualityProcessor(runtime="test")
    first = q.handle(rej())
    assert first and first[0][0] == "alerts.v1" and first[0][2]["payload"]["kind"] == "first_failure"
    assert q.handle(rej()) == []  # same code, same shape: no new alert
    new_code = q.handle(rej(code="OUT_OF_RANGE"))
    assert new_code[0][2]["payload"]["kind"] == "new_error_code" and new_code[0][2]["payload"]["severity"] == "high"
    new_shape = q.handle(rej(keys=("lat", "lon", "speed_mph")))
    assert new_shape[0][2]["payload"]["kind"] == "new_payload_shape"


def test_quality_scorecard_uses_processor_input_count():
    q = QualityProcessor(runtime="test")
    q.handle({"event_type": "pipeline.metrics", "payload": {"transform": "fleetpulse-processor", "runtime": "condense", "stages": {"A": {"in": 1000}}}})
    for _ in range(3):
        q.handle(rej())
    card = q.scorecard()["payload"]
    assert card["inputs_total"] == 1000 and card["rejected_total"] == 3 and card["reject_rate"] == 0.003
    src = card["sources"][0]
    assert src["source_event_type"] == "vehicle.gps" and src["rejected_window"] == 3 and src["health"] == 76


def test_merkle_root_known_shapes():
    a, b, c = sha("a"), sha("b"), sha("c")
    assert merkle_root([]) == GENESIS
    assert merkle_root([a]) == a
    assert merkle_root([a, b]) == sha(a + b)
    assert merkle_root([a, b, c]) == sha(sha(a + b) + sha(c + c))


def test_notary_seals_chain_and_detects_tampering():
    n = NotaryProcessor(runtime="test")
    evs = [{"event_id": f"A-{i}", "event_type": "alert.opened", "run_id": "S1-T", "payload": {"score": i}} for i in range(20)]
    outs = []
    for e in evs:
        outs += n.handle(e, topic="alerts.v1")
    assert len(outs) == 1
    cp = outs[0][2]["payload"]
    assert cp["count"] == 20 and cp["prev_hash"] == GENESIS
    assert cp["merkle_root"] == merkle_root([sha(canonical(e)) for e in evs])
    assert cp["hash"] == checkpoint_hash(1, cp["merkle_root"], GENESIS, 20)
    tampered = copy.deepcopy(evs)
    tampered[7]["payload"]["score"] = 999
    assert merkle_root([sha(canonical(e)) for e in tampered]) != cp["merkle_root"]
    # duplicates (at-least-once delivery) and pipeline telemetry are never sealed
    assert n.handle(evs[0]) == [] and n.handle({"event_id": "PM-1", "event_type": "pipeline.metrics"}) == []
    n.handle({"event_id": "W-1", "event_type": "partner.request"}, topic="workflow.v1")
    second = n.seal()[2]["payload"]
    assert second["prev_hash"] == cp["hash"] and second["seq"] == 2


def test_notary_time_seal():
    n = NotaryProcessor(runtime="test")
    n.handle({"event_id": "A-1", "event_type": "alert.opened"}, wall=1000.0)
    assert [o for o in n.tick(wall=1005.0) if o[2]["event_type"] == "ledger.checkpoint"] == []
    sealed = [o for o in n.tick(wall=1016.0) if o[2]["event_type"] == "ledger.checkpoint"]
    assert sealed and sealed[0][2]["payload"]["count"] == 1


def test_flow_rates_from_samples(monkeypatch):
    from backend.app import clones, projector, stream_ops
    monkeypatch.setattr(stream_ops, "flow_samples", stream_ops.deque(maxlen=91))
    monkeypatch.setitem(projector.stats, "by_topic", {"raw.vehicle.v1": 100, "alerts.v1": 4})
    stream_ops.sample_flow(1000.0)
    monkeypatch.setitem(projector.stats, "by_topic", {"raw.vehicle.v1": 140, "alerts.v1": 5})
    stream_ops.sample_flow(1002.0)
    r = stream_ops.flow_rates()
    assert r["topics"] == {"raw.vehicle.v1": 20.0, "alerts.v1": 0.5}
    assert len(r["history"]) == 1 and set(r["sinks"]) == set(clones.stats)


def test_pulse_city_skips_malformed_without_crashing():
    import inspect

    import pulse_city.engine as pc
    from generator.fleetpulse_generator.scenario import malformed_samples
    cls = next(c for _, c in inspect.getmembers(pc, inspect.isclass) if c.__module__ == pc.__name__ and hasattr(c, "handle"))
    city = cls()
    for ev in malformed_samples():
        assert isinstance(city.handle(ev), list)  # never raises; stage B of the processor dead-letters these
    assert city.counters["invalid"] >= 1


def test_quality_endpoint_lists_contract_and_every_source(monkeypatch):
    from backend.app import projector
    from backend.app.routers import streamops
    monkeypatch.setitem(projector.stats, "by_type", {"vehicle.gps": 12, "zone.status": 3})
    q = streamops.quality()
    by = {s["source_event_type"]: s for s in q["sources"]}
    assert by["vehicle.gps"]["inputs"] == 12 and by["vehicle.gps"]["health"] == 100 and by["vehicle.gps"]["topic"] == "raw.vehicle.v1"
    gps = q["contract"]["types"]["vehicle.gps"]["fields"]
    assert {"field": "lat", "min": -90, "max": 90, "required": True} in gps
    assert "UNKNOWN_VERSION" in q["contract"]["codes"] and len(q["inject_preview"]) == 4
