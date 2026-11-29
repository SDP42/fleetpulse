"""Condense connector budget (rulebook §07: ≤ 10 connectors) and the two edge connectors' pure logic."""
import importlib.util
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import condense_check  # noqa: E402


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), ROOT / "condense" / name / "main.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_connector_manifest_is_within_the_caps_and_consistent():
    m = condense_check.load()
    assert condense_check.check(m) == []
    on_canvas = [c for c in m["connectors"] if c["status"] in condense_check.COUNTED]
    assert len(on_canvas) <= m["caps"]["connectors"] == 10
    assert len(m["topics"]) == 9  # the 10th topic stays reserved


def test_check_catches_an_eleventh_connector_and_a_foreign_topic():
    m = condense_check.load()
    extra = [{"order": 20 + i, "name": f"x{i}", "kind": "prebuilt input", "outputs": ["raw.vehicle.v1"], "status": "planned"} for i in range(3)]
    m["connectors"] += extra + [{"order": 30, "name": "bad", "kind": "prebuilt input", "outputs": ["other.v1"], "status": "planned"}]
    errs = condense_check.check(m)
    assert any("cap is 10" in e for e in errs)
    assert any("other.v1" in e for e in errs)


def test_every_custom_connector_dir_in_the_repo_is_in_the_manifest():
    dirs = {p.parent.name for p in (ROOT / "condense").glob("*/topology.json")}
    listed = {c.get("dir") for c in condense_check.load()["connectors"]}
    assert dirs <= listed


def test_partner_gateway_routes_only_partner_requests_and_only_to_https():
    gw = load("partner-gateway")
    req = json.dumps({"event_type": "partner.request", "event_id": "E1", "payload": {"party": "insurer"}})
    assert gw.route(req, {"insurer": "https://ins.example/hook"}, None)[:2] == ("insurer", "https://ins.example/hook")
    assert gw.route(req, {}, None)[:2] == ("insurer", None)  # dry-run
    assert gw.route(req, {"insurer": "http://plain.example"}, None)[1] is None  # never plain HTTP
    assert gw.route(json.dumps({"event_type": "trip.state"}), {}, None) is None
    assert gw.route(b"not json", {}, None) is None
    hb = gw.heartbeat("condense", Counter({"insurer:dry-run": 2}), 0.0, "dry-run")
    assert hb["event_type"] == "pipeline.metrics" and hb["payload"]["transform"] == "partner-gateway"
    assert hb["payload"]["runtime"] == "condense" and hb["payload"]["counters"] == {"insurer:dry-run": 2}


def test_open_meteo_feed_builds_weather_and_tide_and_fails_soft(monkeypatch):
    om = load("open-meteo-feed")
    import time as _t
    hour = _t.strftime("%Y-%m-%dT%H:00", _t.gmtime(_t.time() + 19800))

    def fake_get(url, **_):
        if "air-quality" in url:
            return {"current": {"pm2_5": 41.0, "us_aqi": 112}}
        if "marine" in url:
            return {"hourly": {"time": [hour, hour + "x", hour + "y"], "sea_level_height_msl": [1.2, 1.9, 0.4]}}
        return {"current": {"temperature_2m": 31.0, "apparent_temperature": 36.0, "rain": 12.5, "weather_code": 63, "time": hour}}

    monkeypatch.setattr(om, "get", fake_get)
    evs = {e["event_type"]: e for e in om.observations()}
    assert evs["weather.observation"]["payload"]["rain_mm_h"] == 12.5
    assert evs["weather.observation"]["payload"]["us_aqi"] == 112
    assert evs["tide.observation"]["payload"]["next2h_max_m"] == 1.9
    assert evs["tide.observation"]["payload"]["day_min_m"] == 0.4

    def down(url, **_):
        raise OSError("offline")
    monkeypatch.setattr(om, "get", down)
    assert om.observations() == []
    hb = om.heartbeat("condense", {"polls": 1}, 0.0, 300.0)
    assert hb["payload"]["transform"] == "open-meteo-feed" and hb["payload"]["outputs"] == ["raw.context.v1"]
