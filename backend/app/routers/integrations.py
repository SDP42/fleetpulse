"""Integrations: registry, real-world services, open-format exports and the partner sandbox inboxes."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import PlainTextResponse, Response
from sqlalchemy import select

from fleetpulse_processor.reference import HOTSPOTS, STATIONS, ZONES

from .. import projector
from ..db import SessionLocal
from ..features import geo
from ..hub import hub
from ..integrations import partners, realworld
from ..integrations.sandbox import STORE
from ..models import AutomationRun, Projection
from ..simulator import sim

router = APIRouter(prefix="/api")


@router.get("/integrations")
def integrations():
    return {"integrations": partners.registry(),
            "sandbox_activity": {k: len(v) for k, v in STORE.items()},
            "how_to_go_live": "Set FP_<PARTNER>_URL (and credentials) to a real provider; the clone is bypassed."}


# ---------------------------------------------------------------- real-world services
@router.get("/integrations/weather")
def live_weather(lat: float = 19.076, lon: float = 72.879):
    return realworld.weather(lat, lon)


@router.post("/integrations/weather/inject")
def inject_live_weather(lat: float = 19.076, lon: float = 72.879):
    """Feed the current real rain reading into the running pipeline as a weather.rain event."""
    w = realworld.weather(lat, lon)
    if w.get("rain_mm_h") is None:
        raise HTTPException(503, "live weather unavailable")
    sim.inject({"schema_version": "1.0", "event_id": f"OM-{int(datetime.now().timestamp())}", "event_type": "weather.rain",
                "source": "open-meteo", "entity_id": "WARD-LIVE",
                "payload": {"ward": "Mumbai (Open-Meteo grid)", "rain_mm_h": float(w["rain_mm_h"]), "gauge": "open-meteo"}})
    return {"injected": True, "rain_mm_h": w["rain_mm_h"], "attribution": w.get("attribution")}


@router.get("/integrations/route")
def road_route(vehicle_id: str = "EV-07", to: str = Query("Z-1", description="zone, station or hotspot id")):
    gps = (sim.processor.vehicles.get(vehicle_id) or {}).get("gps")
    if not gps:
        raise HTTPException(404, "no position for vehicle yet")
    dest = {**{k: (v["lat"], v["lon"]) for k, v in STATIONS.items()}, **{k: (v["lat"], v["lon"]) for k, v in HOTSPOTS.items()},
            "Z-1": (19.0660, 72.8650), "Z-2": (19.0668, 72.8662)}.get(to)
    if not dest:
        raise HTTPException(404, "unknown destination")
    return {"from": vehicle_id, "to": to, **realworld.route((gps["lat"], gps["lon"]), dest)}


@router.get("/runs/current/vehicles/{vehicle_id}/public-chargers/routed")
def routed_chargers(vehicle_id: str, k: int = Query(3, ge=1, le=5)):
    """Nearest OSM public chargers with real road distance/time from OSRM."""
    gps = (sim.processor.vehicles.get(vehicle_id) or {}).get("gps")
    if not gps:
        raise HTTPException(404, "no position for vehicle yet")
    near = geo.nearest_chargers(gps["lat"], gps["lon"], k)
    for st in near["stations"]:
        st["road"] = {x: y for x, y in realworld.route((gps["lat"], gps["lon"]), (st["lat"], st["lon"])).items() if x != "geometry"}
    return near


# ---------------------------------------------------------------- open-format exports
@router.get("/export/fleet.geojson")
def geojson():
    feats = []
    for vid, st in sim.processor.vehicles.items():
        g = st.get("gps")
        if g:
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [g["lon"], g["lat"]]},
                          "properties": {"kind": "vehicle", "id": vid, "speed_kph": g["speed_kph"],
                                         "soc_pct": (st.get("ev") or {}).get("soc_pct")}})
    for hid, h in HOTSPOTS.items():
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [h["lon"], h["lat"]]},
                      "properties": {"kind": "hotspot", "id": hid, "name": h["name"],
                                     "status": "flooded" if hid in sim.processor.hazards.active else "clear"}})
    for sid, s in STATIONS.items():
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [s["lon"], s["lat"]]},
                      "properties": {"kind": "station", "id": sid, "name": s["name"]}})
    return Response(content=__import__("json").dumps({"type": "FeatureCollection", "features": feats,
                    "properties": {"run_id": sim.run_id, "note": "synthetic fleet"}}), media_type="application/geo+json")


@router.get("/export/service-bookings.ics")
def ics():
    def stamp(iso: str) -> str:
        return datetime.fromisoformat(iso).astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FleetPulse//Service bookings//EN", "CALSCALE:GREGORIAN"]
    for b in STORE["dealer"]:
        lines += ["BEGIN:VEVENT", f"UID:{b['booking_id']}@fleetpulse", f"DTSTAMP:{stamp(b['received_at'])}",
                  f"DTSTART:{stamp(b['slot_start'])}", f"DTEND:{stamp(b['slot_end'])}",
                  f"SUMMARY:{b['vehicle_id']} — {b['job']} ({b['status']})", f"LOCATION:{b['workshop']}",
                  "DESCRIPTION:Synthetic FleetPulse booking (sandbox).", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return Response("\r\n".join(lines) + "\r\n", media_type="text/calendar")


@router.get("/prometheus", response_class=PlainTextResponse)
def prometheus():
    c = sim.processor.counters
    out = ["# HELP fleetpulse_events_total Events seen by the stream processor", "# TYPE fleetpulse_events_total counter"]
    out += [f'fleetpulse_events_total{{stage="{k}"}} {v}' for k, v in c.items()]
    out += ["# TYPE fleetpulse_topic_messages_total counter"]
    out += [f'fleetpulse_topic_messages_total{{topic="{t}"}} {n}' for t, n in projector.stats["by_topic"].items()]
    with SessionLocal() as s:
        trips = s.scalars(select(Projection).where(Projection.run_id == sim.run_id, Projection.kind == "trip")).all()
        autos = s.scalars(select(AutomationRun).where(AutomationRun.run_id == sim.run_id)).all()
    out += ["# TYPE fleetpulse_trip_risk gauge"] + [f'fleetpulse_trip_risk{{trip="{t.entity_id}"}} {t.payload["risk"]["R"]}' for t in trips]
    out += ["# TYPE fleetpulse_trip_lateness_minutes gauge"] + [
        f'fleetpulse_trip_lateness_minutes{{trip="{t.entity_id}"}} {t.payload["lateness_min"]}' for t in trips]
    counts: dict[tuple, int] = {}
    for a in autos:
        counts[(a.tier, a.status)] = counts.get((a.tier, a.status), 0) + 1
    out += ["# TYPE fleetpulse_automation_total counter"] + [
        f'fleetpulse_automation_total{{tier="{t}",status="{s}"}} {n}' for (t, s), n in counts.items()]
    out += ["# TYPE fleetpulse_ws_clients gauge", f"fleetpulse_ws_clients {len(hub.clients)}",
            "# TYPE fleetpulse_hazards_active gauge", f"fleetpulse_hazards_active {len(sim.processor.hazards.active)}"]
    return "\n".join(out) + "\n"


@router.get("/zones")
def zones():
    return ZONES
