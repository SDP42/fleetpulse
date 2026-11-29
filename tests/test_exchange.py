"""Charge Exchange: the book clears by need (reserve gap + lateness), and the saving is measured against FCFS."""
from datetime import datetime

from fleetpulse_generator.scenario import IST, build_s1
from fleetpulse_processor.engine import Processor
from fleetpulse_processor.exchange import ChargeExchange

NOW = datetime(2026, 11, 28, 10, 30, tzinfo=IST)


def test_priority_beats_fcfs_when_ports_are_scarce():
    ex = ChargeExchange()
    ex.bid("EV-A", "T1", 9.5, 10, 40, NOW)   # asked first, barely short, lots of slack
    ex.bid("EV-B", "T2", 4.0, 10, 3, NOW.replace(minute=31))  # asked later, far short, nearly late
    fills = ex.clear({"S": {"total_ports": 1, "occupied_ports": 0, "queue_count": 0}}, NOW)
    by = {f["vehicle_id"]: f for f in fills}
    assert by["EV-B"]["wait_min"] == 0 and by["EV-B"]["rank"] == 1
    assert by["EV-A"]["wait_min"] > 0 and by["EV-B"]["late_min_saved_vs_fcfs"] > 0
    assert by["EV-A"]["price_per_kwh"] > 18  # 10:30 is peak


def test_s1_emits_exchange_fill_for_low_reserve_ev():
    p, fills = Processor(), []
    for t, ev in build_s1(start=NOW.replace(minute=0)):
        if t > 900:
            break
        fills += [o for topic, _k, o in p.handle(ev) if o.get("event_type") == "exchange.fill"]
    assert fills and fills[0]["payload"]["vehicle_id"] == "EV-07"
