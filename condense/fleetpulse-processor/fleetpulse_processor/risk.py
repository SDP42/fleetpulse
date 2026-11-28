"""Stage E — explainable predictive risk (solution concept §11–12).

R = 100 × (0.35·D + 0.20·H + 0.15·E + 0.10·C + 0.10·L + 0.10·S)

R is an ordinal review-priority index, NOT a probability. Components stay visible.
"""
from __future__ import annotations

from dataclasses import dataclass, field

WEIGHTS = {"D": 0.35, "H": 0.20, "E": 0.15, "C": 0.10, "L": 0.10, "S": 0.10}

BANDS = [(35, "routine"), (60, "monitor"), (80, "high"), (101, "urgent")]


def clip(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, x))


def deadline_pressure(slack_min: float) -> float:
    """Slack +15 min → 0; zero → 0.5; −15 min → 1."""
    return clip((15 - slack_min) / 30)


def energy_deficit(arrival_soc_pct: float, reserve_pct: float) -> float:
    return clip((reserve_pct - arrival_soc_pct) / reserve_pct)


def congestion(mean_kph: float, baseline_kph: float, distinct_vehicles: int, min_vehicles: int = 3) -> tuple[float, bool]:
    """Returns (C, confident). Requires ≥3 distinct vehicles before calling it a collective hotspot."""
    c = clip(1 - mean_kph / baseline_kph)
    return (c, True) if distinct_vehicles >= min_vehicles else (c * 0.5, False)


def loading_uncertainty(expected_wait_min: float | None, fresh: bool) -> float:
    if expected_wait_min is None or not fresh:
        return 0.5  # unknown is not "available"
    return clip(expected_wait_min / 15)


def safety_patterns(weighted_count_5min: float) -> float:
    return clip(weighted_count_5min / 5)


def arrival_soc(usable_kwh: float, soc_pct: float, km: float, kwh_per_km: float) -> float:
    energy = usable_kwh * soc_pct / 100
    trip = km * kwh_per_km
    return 100 * (energy - trip) / usable_kwh


def charge_minutes(added_kwh: float, effective_kw: float) -> float:
    return 60 * added_kwh / effective_kw


def band_of(r: float) -> str:
    for hi, name in BANDS:
        if r < hi:
            return name
    return "urgent"


@dataclass
class RiskResult:
    R: float
    band: str
    components: dict[str, float | None]
    weights: dict[str, float]
    applicable: list[str] = field(default_factory=list)
    provisional: bool = False


def score(components: dict[str, float | None]) -> RiskResult:
    """Weighted score; components set to None are not applicable and weights are renormalized."""
    applicable = [k for k, v in components.items() if v is not None]
    total_w = sum(WEIGHTS[k] for k in applicable) or 1.0
    weights = {k: WEIGHTS[k] / total_w for k in applicable}
    r = 100 * sum(weights[k] * float(components[k]) for k in applicable)
    return RiskResult(R=round(r, 1), band=band_of(r), components=components, weights=weights, applicable=applicable)
