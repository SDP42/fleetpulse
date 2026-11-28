"""Condense's prebuilt Data Simulator (Telematics) feeds raw.vehicle.v1 in its own schema: stage B adapts it."""
from fleetpulse_processor.engine import Processor


def sim(lat, lon, vid="20101093", ts=1795885268):
    return {"vehicleId": vid, "timestamp": ts, "location": {"lat": lat, "lon": lon}, "speed": 22.5, "rpm": 1800,
            "fuelLevel": 66.8, "engineTemp": 92, "tirePressure": {"frontLeft": 33.4}, "ignition": "on"}


def test_out_of_region_probe_is_geofenced_to_dead_letter():
    p = Processor()
    outs = p.handle(sim(27.24, -151.49))
    assert len(outs) == 1 and outs[0][0] == "rejected.v1"
    dl = outs[0][2]
    assert dl["error_code"] == "OUT_OF_REGION" and dl["entity_id"] == "PROBE-20101093" and dl["source_event_type"] == "vehicle.gps"
    assert p.meter.rejected["OUT_OF_REGION"] == 1


def test_in_region_probe_becomes_anonymised_gps_fix():
    p = Processor()
    outs = p.handle(sim(19.076, 72.879))
    assert not [o for o in outs if o[0] == "rejected.v1"]
    assert "PROBE-20101093" in p.vehicles and p.vehicles["PROBE-20101093"]["gps"]["lat"] == 19.076


def test_duplicate_probe_is_deduplicated_and_bad_time_rejected():
    p = Processor()
    p.handle(sim(19.07, 72.88))
    assert p.handle(sim(19.07, 72.88)) == []
    bad = p.handle({"vehicleId": "1", "timestamp": "soon", "location": {"lat": 19.0, "lon": 72.9}})
    assert bad[0][2]["error_code"] == "BAD_TIME"
