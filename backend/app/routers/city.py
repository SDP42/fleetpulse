"""City, safety and BI endpoints: live public data (Open-Meteo, GDELT news) fused with the stream's own evidence."""
from __future__ import annotations

import time
from collections import Counter
from typing import Any

import httpx
from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from fleetpulse_processor.reference import HOTSPOTS, TRIPS, VEHICLES

from ..db import get_db
from ..features import insights
from ..integrations import realworld
from ..models import AutomationRun, EventLog, Projection
from ..simulator import sim

router = APIRouter(prefix="/api")
UA = {"User-Agent": "fleetpulse-hackathon/0.1 (educational, low volume)"}
_cache: dict[str, tuple[float, Any]] = {}


def _cached(key: str, ttl: float, fn):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    val = fn()
    _cache[key] = (time.time(), val)
    return val


@router.get("/city/live")
def city_live():
    """Live Mumbai conditions: weather + 24 h rain outlook + air quality (Open-Meteo, CC BY 4.0) and active hazards."""
    lat, lon = 19.0760, 72.8777

    def outlook():
        try:
            r = httpx.get(realworld.OPEN_METEO, params={"latitude": lat, "longitude": lon, "timezone": "Asia/Kolkata",
                                                        "hourly": "precipitation_probability,precipitation,temperature_2m,apparent_temperature,wind_speed_10m",
                                                        "forecast_days": 2}, headers=UA, timeout=8)
            r.raise_for_status()
            h = r.json()["hourly"]
            now = time.strftime("%Y-%m-%dT%H:00", time.localtime(time.time() + 19800 - time.timezone - (time.altzone if time.daylight and time.localtime().tm_isdst else 0) * 0))
            i = next((k for k, t in enumerate(h["time"]) if t >= now[:13]), 0)
            return [{"t": h["time"][k][11:16], "rain_mm": h["precipitation"][k], "rain_prob": h["precipitation_probability"][k],
                     "temp_c": h["temperature_2m"][k], "feels_c": h["apparent_temperature"][k], "wind_kmh": h["wind_speed_10m"][k]}
                    for k in range(i, min(i + 24, len(h["time"])))]
        except (httpx.HTTPError, KeyError, ValueError):
            return []

    def aq_hourly():
        try:
            r = httpx.get("https://air-quality-api.open-meteo.com/v1/air-quality",
                          params={"latitude": lat, "longitude": lon, "hourly": "us_aqi,pm2_5", "forecast_days": 1, "timezone": "Asia/Kolkata"},
                          headers=UA, timeout=8)
            r.raise_for_status()
            h = r.json()["hourly"]
            return [{"t": t[11:16], "aqi": a, "pm2_5": p} for t, a, p in zip(h["time"], h["us_aqi"], h["pm2_5"])]
        except (httpx.HTTPError, KeyError, ValueError):
            return []

    return {"weather": realworld.weather(lat, lon), "air": realworld.air_quality(lat, lon),
            "outlook": _cached("outlook", 900, outlook), "aq_hourly": _cached("aqh", 900, aq_hourly),
            "hazards": [{"id": k, **v} for k, v in sim.processor.hazards.active.items()],
            "hotspots": [{"id": k, **v, "active": k in sim.processor.hazards.active} for k, v in HOTSPOTS.items()],
            "sim_rain_mm_h": sim.processor.hazards.rain_mm_h,
            "attribution": "Weather and air quality by Open-Meteo.com (CC BY 4.0)"}


@router.get("/city/news")
def city_news(q: str = "Mumbai (traffic OR waterlogging OR flooding OR accident OR monsoon)"):
    """Live news that affects city traffic, from the GDELT DOC 2.0 API (free, no key; links go to the publishers)."""
    def go():
        try:
            r = httpx.get("https://api.gdeltproject.org/api/v2/doc/doc",
                          params={"query": f"{q} sourcelang:english", "mode": "artlist", "maxrecords": 25, "format": "json",
                                  "sort": "datedesc", "timespan": "3d"}, headers=UA, timeout=15)
            r.raise_for_status()
            arts = r.json().get("articles", [])
        except (httpx.HTTPError, ValueError):
            return {"source": "fallback", "articles": []}
        tags = {"flood": ("flood", "waterlog", "rain", "monsoon", "inundat"), "traffic": ("traffic", "jam", "congestion", "diversion"),
                "closure": ("closed", "closure", "shut", "block"), "accident": ("accident", "collision", "crash")}
        out = []
        for a in arts:
            title = a.get("title", "")
            tl = title.lower()
            out.append({"title": title, "url": a.get("url"), "domain": a.get("domain"), "seen": a.get("seendate"),
                        "tags": [k for k, ws in tags.items() if any(w in tl for w in ws)]})
        return {"source": "GDELT DOC 2.0 (gdeltproject.org)", "articles": out}
    key = f"news:{q}"
    out = _cached(key, 600, go)
    if out["source"] == "fallback":  # don't keep a failure for 10 minutes
        _cache[key] = (time.time() - 540, out)
    return out


@router.get("/safety/overview")
def safety(db: Session = Depends(get_db)):
    return insights.safety_overview(db, sim.run_id)


@router.get("/insights/summary")
def insights_summary(db: Session = Depends(get_db)):
    """BI for the operations lead: promise health, causes, automation, data volume per topic, model quality."""
    run = sim.run_id
    trips = [p.payload for p in db.scalars(select(Projection).where(Projection.run_id == run, Projection.kind == "trip"))]
    late = [t for t in trips if t["lateness_min"] > 0]
    reasons = Counter(r for t in trips for r in t.get("reason_codes", []))
    bands = Counter(t["risk"]["band"] for t in trips)
    by_hub: dict[str, dict[str, int]] = {}
    for t in trips:
        hub = VEHICLES.get(t["vehicle_id"], {}).get("hub", "?")
        h = by_hub.setdefault(hub, {"trips": 0, "late": 0})
        h["trips"] += 1
        h["late"] += t["lateness_min"] > 0
    topics = dict(db.execute(select(EventLog.topic, func.count()).where(EventLog.run_id == run).group_by(EventLog.topic)).all())
    autos = db.scalars(select(AutomationRun).where(AutomationRun.run_id == run)).all()
    tiers = Counter(a.tier for a in autos)
    status = Counter(a.status for a in autos)
    hist = Counter(min(30, max(-30, int(round(t["lateness_min"] / 5) * 5))) for t in trips)
    return {"run_id": run, "clock_ist": sim.status()["clock_ist"], "trips": len(trips), "planned_trips": len(TRIPS),
            "on_time_pct": round(100 * (1 - len(late) / max(1, len(trips))), 1),
            "first_attempt": {"flagged": sum(1 for t in trips if (t.get("first_attempt") or {}).get("status") == "flagged"),
                              "avoided": sum(1 for t in trips if (t.get("first_attempt") or {}).get("avoided"))},
            "late": len(late), "avg_late_min": round(sum(t["lateness_min"] for t in late) / max(1, len(late)), 1),
            "risk_bands": dict(bands), "reasons": dict(reasons.most_common()), "by_hub": by_hub,
            "lateness_hist": sorted(hist.items()), "events_by_topic": topics,
            "automation": {"tiers": dict(tiers), "status": dict(status), "total": len(autos)},
            "fleet": {"vehicles": len(VEHICLES), "ev_share": round(100 * sum(v["type"] == "ev" for v in VEHICLES.values()) / len(VEHICLES))}}


@router.get("/insights/history")
def insights_history(db: Session = Depends(get_db)):
    """Series for the BI charts, rebuilt from the event log so a freshly opened page is never empty.
    On-time % per scenario minute (latest state of each trip so far) and input records per scenario minute."""
    from datetime import datetime, timedelta
    run = sim.run_id
    ist = lambda iso: (datetime.fromisoformat(iso.replace("Z", "+00:00")) + timedelta(hours=5, minutes=30)).strftime("%H:%M")  # noqa: E731
    latest: dict[str, float] = {}
    on_time: list[dict[str, Any]] = []
    rows = db.execute(select(EventLog.payload).where(EventLog.run_id == run, EventLog.topic == "state.v1",
                                                     EventLog.event_type == "trip.state").order_by(EventLog.id)).scalars()
    for ev in rows:
        p = ev.get("payload") or {}
        at = p.get("feature_as_of")
        if not at or "lateness_min" not in p:
            continue
        latest[ev.get("trip_id") or p.get("trip_id")] = p["lateness_min"]
        label = ist(at)
        pct = round(100 * sum(1 for v in latest.values() if v <= 0) / len(latest), 1)
        if on_time and on_time[-1]["x"] == label:
            on_time[-1]["y"] = pct
        else:
            on_time.append({"x": label, "y": pct})
    per_min = Counter()
    for t in db.execute(select(EventLog.event_time).where(EventLog.run_id == run, EventLog.topic.like("raw.%"))).scalars():
        if t:
            try:
                per_min[ist(t)] += 1
            except ValueError:
                continue
    return {"run_id": run, "on_time": on_time[-60:], "records_per_min": [{"x": k, "y": v} for k, v in sorted(per_min.items())][-60:]}


@router.get("/city/pulse")
def city_pulse(db: Session = Depends(get_db)):
    """pulse-city outputs for this run (flood risk, Cargo Shield, welfare advisories) + the live tide curve."""
    from sqlalchemy import desc, or_
    run = sim.run_id
    rows = db.scalars(select(EventLog).where(EventLog.run_id == run, EventLog.topic == "alerts.v1",
                                             or_(EventLog.event_type.like("flood.%"), EventLog.event_type.like("security.%"),
                                                 EventLog.event_type.like("welfare.%"))).order_by(desc(EventLog.id)).limit(40)).all()
    td = realworld.tide(18.95, 72.82)
    return {"run_id": run, "alerts": [{"event_id": r.event_id, "event_type": r.event_type, "event_time": r.event_time,
                                       "payload": (r.payload or {}).get("payload", {})} for r in rows],
            "tide": {k: td.get(k) for k in ("source", "now_m", "next2h_max_m", "day_min_m", "day_max_m", "series", "attribution", "error")}}


@router.get("/impact")
def impact(db: Session = Depends(get_db)):
    """Impact Scorecard for this run (sum of ledger-recorded decision outcomes)."""
    from .. import ledger
    from ..features.impact import scorecard
    trips = [p.payload for p in db.scalars(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip"))]
    return {"run_id": sim.run_id, **scorecard(ledger.entries(sim.run_id, 2000), trips)}


@router.get("/emergency")
def emergency(db: Session = Depends(get_db)):
    """Golden-Hour incidents from the pulse-city transform, with the vans asked to yield."""
    rows = db.scalars(select(EventLog).where(EventLog.run_id == sim.run_id, EventLog.event_type.like("emergency.%"))
                      .order_by(EventLog.id.desc()).limit(60)).all()
    incidents = [r.payload["payload"] for r in rows if r.event_type == "emergency.incident"]
    yields = [r.payload["payload"] for r in rows if r.event_type == "emergency.yield"]
    for i in incidents:
        i["yielding"] = [y["vehicle_id"] for y in yields if y.get("incident_id") == i["incident_id"]]
    return {"incidents": incidents}


@router.get("/exchange")
def exchange(db: Session = Depends(get_db)):
    """Charge Exchange fills from the processor: need-ranked port matches and the measured saving vs first-come-first-served."""
    rows = db.scalars(select(EventLog).where(EventLog.run_id == sim.run_id, EventLog.event_type == "exchange.fill")
                      .order_by(EventLog.id.desc()).limit(80)).all()
    fills = [{**r.payload["payload"], "time": r.event_time} for r in rows]
    book: dict[str, dict] = {}
    for f in fills:  # newest first: latest match per vehicle is the live book
        book.setdefault(f["vehicle_id"], f)
    live = sorted(book.values(), key=lambda f: f["rank"])
    return {"book": live, "fills": fills[:30], "total_fills": len(rows),
            "late_min_saved_vs_fcfs": max((f.get("late_min_saved_vs_fcfs") or 0 for f in fills[:1]), default=0)}
