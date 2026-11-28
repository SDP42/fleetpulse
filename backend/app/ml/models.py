"""Learned models on top of the rule engine.

* ETA correction — HistGradientBoosting regressor predicting true lateness from the stream state plus
  context the rules ignore (rain intensity, probe count, feed gaps).
* Late-delivery classifier — a small neural network (MLP, 2 hidden layers) giving P(late).

Training data comes from the labeled scenario generator; every scenario is run through the *actual*
stream processor so features match production exactly. Evaluation uses held-out seeds and reports the
rule baseline and a GPS/deadline-only ablation side by side (solution concept §15).
"""
from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import f1_score, mean_absolute_error, precision_score, recall_score, roc_auc_score
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from fleetpulse_generator.dataset import scenario
from fleetpulse_processor.engine import Processor

from .. import ROOT

ART = Path(__file__).parent / "artifacts"
METRICS = ROOT / "docs" / "ml" / "metrics.json"
VERSION = "fp-ml-1.0"
FEATURES = ["R", "D", "H", "E", "C", "L", "S", "slack_min", "remaining_km", "arrival_soc", "travel_min", "bay_wait",
            "provisional", "rain_mm_h", "probes", "speed_ratio", "zone_missing", "harsh_5min"]
TRAIN_SEEDS = range(0, 2400)
TEST_SEEDS = range(50_000, 50_600)


def features(state: dict, ctx: dict) -> list[float]:
    r = state["risk"]
    comp = r["components"]
    bd = state.get("breakdown_min") or {}

    def v(x, d=-1.0):
        return d if x is None else float(x)

    return [r["R"], v(comp.get("D")), v(comp.get("H")), v(comp.get("E")), v(comp.get("C")), v(comp.get("L")),
            v(comp.get("S")), state["slack_min"], state["remaining_km"], v(state.get("arrival_soc_pct")),
            v(bd.get("travel")), v(bd.get("bay_wait")), 1.0 if state.get("freshness_status") != "fresh" else 0.0,
            v(ctx.get("rain_mm_h"), 0.0), v(ctx.get("probes"), 0.0), v(ctx.get("speed_ratio"), 1.0),
            1.0 if any(m.startswith("zone") for m in state.get("missing_inputs", [])) else 0.0, v(ctx.get("harsh"), 0.0)]


def context_from(p: Processor, state: dict) -> dict:
    seg = next(iter(p.trips[state["trip_id"]]["route_segments"]), None)
    road = p.roads.get(seg) or {}
    return {"rain_mm_h": p.hazards.rain_mm_h, "probes": road.get("distinct_vehicles", 0),
            "speed_ratio": (road["mean_speed_kph"] / road["baseline_speed_kph"]) if road else 1.0,
            "harsh": len(p.vehicles.get(state["vehicle_id"], {}).get("driving", []))}


def _row(seed: int) -> tuple[list[float], float, bool, float, float] | None:
    events, truth = scenario(seed)
    p = Processor()
    last = None
    for _, ev in events:
        for topic, _, out in p.handle(ev):
            if topic == "state.v1" and out["trip_id"] == "TR-09":
                last = out["payload"]
    if not last:
        return None
    rule_late = -last["slack_min"]  # rule-based projected lateness (negative = slack)
    gps_only = (last["remaining_km"] / 43.2 * 60) + 5 - (truth.deadline_min)  # free-flow ablation
    return features(last, context_from(p, last)), truth.late_min, truth.late, rule_late, gps_only


def build(seeds) -> dict[str, np.ndarray]:
    rows = [r for r in (_row(s) for s in seeds) if r]
    X, y, yb, rule, gps = map(np.array, zip(*rows))
    return {"X": X.astype(float), "y": y.astype(float), "yb": yb.astype(int), "rule": rule.astype(float), "gps": gps.astype(float)}


def train() -> dict[str, Any]:
    tr, te = build(TRAIN_SEEDS), build(TEST_SEEDS)
    reg = HistGradientBoostingRegressor(max_iter=300, learning_rate=0.06, max_leaf_nodes=24, random_state=3)
    reg.fit(tr["X"], tr["y"])
    clf = make_pipeline(StandardScaler(), MLPClassifier(hidden_layer_sizes=(32, 16), alpha=1e-3, max_iter=600,
                                                        early_stopping=True, random_state=5))
    clf.fit(tr["X"], tr["yb"])
    ART.mkdir(parents=True, exist_ok=True)
    joblib.dump({"reg": reg, "clf": clf, "features": FEATURES, "version": VERSION}, ART / "models.joblib")

    pred = reg.predict(te["X"])
    prob = clf.predict_proba(te["X"])[:, 1]
    R = te["X"][:, 0]

    def cls(y_hat):
        return {"precision": round(float(precision_score(te["yb"], y_hat, zero_division=0)), 3),
                "recall": round(float(recall_score(te["yb"], y_hat, zero_division=0)), 3),
                "f1": round(float(f1_score(te["yb"], y_hat, zero_division=0)), 3)}

    metrics = {
        "version": VERSION, "train_scenarios": int(len(tr["y"])), "test_scenarios": int(len(te["y"])),
        "test_late_share": round(float(te["yb"].mean()), 3),
        "eta_mae_min": {"gps_deadline_only": round(float(mean_absolute_error(te["y"], te["gps"])), 2),
                        "rule_engine": round(float(mean_absolute_error(te["y"], te["rule"])), 2),
                        "ml_corrected": round(float(mean_absolute_error(te["y"], pred)), 2)},
        "late_detection": {"gps_deadline_only": cls((te["gps"] > 0).astype(int)),
                           "rule_projected_late": cls((te["rule"] > 0).astype(int)),
                           "rule_R_ge_60": cls((R >= 60).astype(int)),
                           "mlp_p_ge_0.5": cls((prob >= 0.5).astype(int)),
                           "mlp_auc": round(float(roc_auc_score(te["yb"], prob)), 3)},
        "notes": "Held-out seeds; synthetic ground truth includes rain slowdown and stale bay feeds that rules ignore. "
                 "Results describe the simulator, not real-world performance.",
    }
    METRICS.parent.mkdir(parents=True, exist_ok=True)
    METRICS.write_text(json.dumps(metrics, indent=2))
    return metrics


_lock = threading.Lock()
_models: dict | None = None


def load() -> dict:
    global _models
    with _lock:
        if _models is None:
            if not (ART / "models.joblib").exists():
                train()
            _models = joblib.load(ART / "models.joblib")
    return _models


def predict(state: dict, ctx: dict) -> dict[str, Any]:
    m = load()
    x = np.array([features(state, ctx)])
    late = float(m["reg"].predict(x)[0])
    p = float(m["clf"].predict_proba(x)[0, 1])
    rule_late = -state["slack_min"]
    return {"p_late": round(p, 3), "ml_lateness_min": round(late, 1), "rule_lateness_min": round(rule_late, 1),
            "eta_correction_min": round(late - rule_late, 1), "model_version": m["version"]}
