"""Charge Exchange: low-reserve EVs bid for charger ports; the book clears by need, not by who asked first.

priority = 2 x reserve gap (pp) + lateness at risk (min). Price = tariff x time-of-day x queue pressure.
Every clear is compared with first-come-first-served on the same bids, so the saving is measured, not claimed.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

BASE_TARIFF = 18.0  # Rs/kWh, synthetic
QUEUE_SLOT_MIN = 7.0  # minutes one queued session adds


def tod_multiplier(now: datetime) -> float:
    h = now.astimezone(timezone(timedelta(hours=5, minutes=30))).hour  # tariffs follow IST
    return 1.3 if 9 <= h < 12 or 18 <= h < 22 else (0.8 if h < 6 else 1.0)


def _assign(bids: list[dict], ports: dict[str, int], queues: dict[str, int]) -> dict[str, dict]:
    free = dict(ports)
    q = dict(queues)
    out: dict[str, dict] = {}
    for b in bids:
        sid = max(free, key=lambda s: (free[s], -q.get(s, 0))) if free else None
        if sid is None:
            continue
        if free[sid] > 0:
            free[sid] -= 1
            wait = 0.0
        else:
            q[sid] = q.get(sid, 0) + 1
            wait = q[sid] * QUEUE_SLOT_MIN
        out[b["vehicle_id"]] = {"station_id": sid, "wait_min": wait,
                                "late_min": max(0.0, wait - max(0.0, b["slack_min"]))}
    return out


class ChargeExchange:
    def __init__(self) -> None:
        self.bids: dict[str, dict[str, Any]] = {}
        self.last: dict[str, tuple] = {}
        self.fills = 0

    def bid(self, vid: str, tid: str, arr_soc: float, reserve: float, slack_min: float, now: datetime) -> None:
        gap = max(0.0, reserve - arr_soc)
        prev = self.bids.get(vid)
        self.bids[vid] = {"vehicle_id": vid, "trip_id": tid, "arr_soc": round(arr_soc, 1), "slack_min": round(slack_min, 1),
                          "priority": round(2 * gap + max(0.0, 15 - slack_min), 1),
                          "placed_at": prev["placed_at"] if prev else now}

    def withdraw(self, vid: str) -> None:
        self.bids.pop(vid, None)
        self.last.pop(vid, None)

    def clear(self, stations: dict[str, dict], now: datetime) -> list[dict]:
        """Returns one fill per vehicle whose match changed since the last clear."""
        live = {s: st for s, st in stations.items() if st.get("status", "online") == "online"}
        if not self.bids or not live:
            return []
        ports = {s: max(0, st["total_ports"] - st["occupied_ports"]) for s, st in live.items()}
        queues = {s: st.get("queue_count", 0) for s, st in live.items()}
        book = list(self.bids.values())
        prio = _assign(sorted(book, key=lambda b: -b["priority"]), ports, queues)
        fcfs = _assign(sorted(book, key=lambda b: b["placed_at"]), ports, queues)
        saved = round(sum(f["late_min"] for f in fcfs.values()) - sum(f["late_min"] for f in prio.values()), 1)
        tod = tod_multiplier(now)
        fills = []
        for rank, b in enumerate(sorted(book, key=lambda b: -b["priority"]), 1):
            m = prio.get(b["vehicle_id"])
            if not m:
                continue
            key = (m["station_id"], m["wait_min"])
            if self.last.get(b["vehicle_id"]) == key:
                continue
            self.last[b["vehicle_id"]] = key
            self.fills += 1
            price = round(BASE_TARIFF * tod * (1 + 0.15 * queues.get(m["station_id"], 0)), 2)
            fills.append({**{k: v for k, v in b.items() if k != "placed_at"}, "rank": rank, "station_id": m["station_id"],
                          "wait_min": m["wait_min"], "price_per_kwh": price, "tod_multiplier": tod,
                          "fcfs": fcfs.get(b["vehicle_id"]), "book_size": len(book),
                          "late_min_saved_vs_fcfs": saved})
        return fills
