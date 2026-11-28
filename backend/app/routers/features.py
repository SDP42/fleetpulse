"""Ecosystem features: counterfactual replay, evidence packs and partner packets."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..db import get_db
from ..features import counterfactual, evidence, geo, insights, partners
from ..simulator import sim

router = APIRouter(prefix="/api/runs/{r}")


def _run(r: str) -> str:
    return sim.run_id if r in ("current", "latest") else r


def _guard(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except LookupError as e:
        raise HTTPException(404, str(e)) from None


@router.get("/trips/{trip_id}/counterfactual")
def what_if(r: str, trip_id: str, decision_at_s: float = Query(300, ge=30, le=410)):
    return counterfactual.compare(trip_id, sim.seed, round(decision_at_s / 10) * 10)


@router.get("/trips/{trip_id}/evidence-pack")
def evidence_pack(r: str, trip_id: str, db: Session = Depends(get_db)):
    return _guard(evidence.build_pack, db, _run(r), trip_id)


@router.get("/vehicles/{vehicle_id}/fnol")
def fnol(r: str, vehicle_id: str, db: Session = Depends(get_db)):
    return _guard(partners.fnol, db, _run(r), vehicle_id)


@router.get("/vehicles/{vehicle_id}/warranty")
def warranty(r: str, vehicle_id: str, db: Session = Depends(get_db)):
    return _guard(partners.warranty, db, _run(r), vehicle_id)


@router.get("/trips/{trip_id}/carbon")
def carbon(r: str, trip_id: str, db: Session = Depends(get_db)):
    return _guard(partners.carbon, db, _run(r), trip_id)


@router.get("/trips/{trip_id}/ewaybill")
def ewaybill(r: str, trip_id: str, db: Session = Depends(get_db)):
    return _guard(partners.ewaybill, db, _run(r), trip_id)


@router.get("/trips/{trip_id}/customer-message")
def customer_message(r: str, trip_id: str, lang: str = "en", db: Session = Depends(get_db)):
    return _guard(partners.customer_message, db, _run(r), trip_id, lang)


@router.get("/trips/{trip_id}/cpo-request")
def cpo(r: str, trip_id: str, db: Session = Depends(get_db)):
    return _guard(partners.cpo_request, db, _run(r), trip_id)


@router.get("/city/hazards")
def city_hazards(r: str, db: Session = Depends(get_db)):
    return partners.city_hazards(db, _run(r))


@router.get("/vehicles/{vehicle_id}/fair-score")
def fair_score(r: str, vehicle_id: str, db: Session = Depends(get_db)):
    return insights.driver_fair_score(db, _run(r), vehicle_id)


@router.get("/vehicles/{vehicle_id}/battery-certificate")
def battery_certificate(r: str, vehicle_id: str, db: Session = Depends(get_db)):
    return _guard(insights.battery_certificate, db, _run(r), vehicle_id)


@router.get("/planning/surge")
def surge(r: str, demand: float = Query(1.5, ge=1.0, le=3.0), vans: int = Query(5, ge=1, le=40),
          bays: int = Query(2, ge=1, le=20), chargers: int = Query(4, ge=1, le=40)):
    return insights.surge_twin(round(demand, 2), vans, bays, chargers)


@router.get("/vehicles/{vehicle_id}/public-chargers")
def public_chargers(r: str, vehicle_id: str, k: int = Query(5, ge=1, le=20)):
    gps = (sim.processor.vehicles.get(vehicle_id) or {}).get("gps")
    if not gps:
        raise HTTPException(404, "no position for this vehicle yet")
    return geo.nearest_chargers(gps["lat"], gps["lon"], k)
