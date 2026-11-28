"""Unsupervised health-anomaly model (IsolationForest).

Trained at startup on synthetic *normal* telemetry per vehicle profile; scores live readings. It is a
second opinion beside the rule thresholds — it can flag unusual combinations (e.g. warm engine at low RPM
with rising vibration) before any single threshold trips. Synthetic training data; not a certified model.
"""
from __future__ import annotations

from functools import lru_cache

import numpy as np
from sklearn.ensemble import IsolationForest

FEATURES = {
    "diesel-van-v1": ("engine_temp_c", "rpm", "vibration_rms_g", "aux_voltage_v"),
    "ev-van-v1": ("battery_temp_c", "soc_pct", "speed_kph"),
}


def _normal(profile: str, n: int, rng: np.random.Generator) -> np.ndarray:
    if profile == "diesel-van-v1":
        rpm = rng.normal(1900, 250, n)
        temp = 86 + (rpm - 1900) * 0.004 + rng.normal(0, 2.5, n)
        vib = 0.45 + (rpm - 1900) * 0.00008 + rng.normal(0, 0.06, n)
        volt = rng.normal(13.8, 0.15, n)
        return np.c_[temp, rpm, vib, volt]
    soc = rng.uniform(15, 95, n)
    speed = rng.uniform(0, 50, n)
    temp = 28 + speed * 0.08 + rng.normal(0, 1.8, n)
    return np.c_[temp, soc, speed]


@lru_cache(maxsize=4)
def model(profile: str) -> IsolationForest:
    rng = np.random.default_rng(42)
    return IsolationForest(n_estimators=200, contamination=0.02, random_state=7).fit(_normal(profile, 4000, rng))


def score(profile: str, reading: dict) -> dict:
    """Return anomaly score in [0,1] (higher = more unusual) and whether it is flagged."""
    cols = FEATURES.get(profile)
    if not cols or any(reading.get(c) is None for c in cols):
        return {"available": False, "missing": [c for c in (cols or ()) if reading.get(c) is None]}
    x = np.array([[float(reading[c]) for c in cols]])
    m = model(profile)
    raw = -float(m.score_samples(x)[0])  # higher = more anomalous
    base = -float(np.median(m.score_samples(_normal(profile, 500, np.random.default_rng(1)))))
    s = max(0.0, min(1.0, (raw - base) / 0.25))
    return {"available": True, "anomaly_score": round(s, 3), "flagged": bool(m.predict(x)[0] == -1),
            "features": {c: reading[c] for c in cols}, "model": f"isolation-forest/{profile}/v1"}
