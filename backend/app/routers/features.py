"""Ecosystem features: counterfactual replay, evidence packs and partner packets."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..db import get_db
from ..features import counterfactual, evidence, partners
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
