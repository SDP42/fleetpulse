"""Fleet-as-a-sensor: crowd-sensed waterlogging detection (stage D window + correlate).

Each fleet van is a moving speed probe. When ≥3 distinct vehicles crawl below 30% of a known monsoon
hotspot's baseline within 5 minutes, the hotspot is probably flooded. Rain-gauge readings raise
confidence. Two vehicles passing normally (≥60% of baseline) clear it. No single vehicle can raise it.
"""
from __future__ import annotations

import math
from collections import deque
from datetime import datetime, timedelta

from .reference import HAZARD_MIN_VEHICLES, HAZARD_SPEED_RATIO, HOTSPOTS

WINDOW = timedelta(minutes=5)
CLEAR_AFTER = timedelta(seconds=60)  # no crawling probe for a minute + two free-flowing ones


def distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


class HazardDetector:
    def __init__(self) -> None:
        self.slow: dict[str, deque] = {h: deque() for h in HOTSPOTS}
        self.fast: dict[str, deque] = {h: deque() for h in HOTSPOTS}
        self.rain_mm_h: float = 0.0
        self.active: dict[str, dict] = {}
        self.history: list[dict] = []

    def rain(self, mm_h: float) -> None:
        self.rain_mm_h = mm_h

    def observe(self, vid: str, lat: float, lon: float, speed: float, now: datetime, event_id: str) -> list[dict]:
        """Returns hazard transitions: {'event_type': 'city.hazard_opened'|'city.hazard_cleared', ...}."""
        out: list[dict] = []
        for hid, hs in HOTSPOTS.items():
            if distance_m(lat, lon, hs["lat"], hs["lon"]) > hs["radius_m"]:
                continue
            ratio = speed / hs["baseline_speed_kph"]
            (self.slow if ratio < HAZARD_SPEED_RATIO else self.fast if ratio >= 0.6 else {}).get(hid, deque()).append(
                (now, vid, speed, event_id))
            for q in (self.slow[hid], self.fast[hid]):
                while q and now - q[0][0] > WINDOW:
                    q.popleft()
            slow_vehicles = {v for _, v, _, _ in self.slow[hid]}
            fast_vehicles = {v for _, v, _, _ in self.fast[hid]}
            if hid not in self.active and len(slow_vehicles) >= HAZARD_MIN_VEHICLES:
                speeds = [s for _, _, s, _ in self.slow[hid]]
                conf = min(0.95, 0.45 + 0.1 * len(slow_vehicles) + (0.25 if self.rain_mm_h >= 20 else 0))
                h = {"hotspot_id": hid, "name": hs["name"], "lat": hs["lat"], "lon": hs["lon"],
                     "distinct_vehicles": len(slow_vehicles), "mean_speed_kph": round(sum(speeds) / len(speeds), 1),
                     "baseline_speed_kph": hs["baseline_speed_kph"], "rain_mm_h": self.rain_mm_h,
                     "confidence": round(conf, 2), "since": now.isoformat(),
                     "evidence_event_ids": [e for *_, e in list(self.slow[hid])[-6:]]}
                self.active[hid] = h
                self.history.append({**h, "status": "open"})
                out.append({"event_type": "city.hazard_opened", **h})
            recent_slow = {v for t, v, _, _ in self.slow[hid] if now - t <= CLEAR_AFTER}
            if hid in self.active and len(fast_vehicles) >= 2 and not recent_slow:
                h = self.active.pop(hid)
                self.history.append({**h, "status": "cleared", "cleared_at": now.isoformat()})
                out.append({"event_type": "city.hazard_cleared", **h, "cleared_at": now.isoformat()})
        return out
