"""Domino View: options are priced by the knock-on delay they put on other deliveries."""
from datetime import datetime

from fleetpulse_generator.scenario import IST, build_s1
from fleetpulse_processor.engine import Processor

START = datetime(2026, 11, 28, 10, 0, tzinfo=IST)


def test_every_option_has_a_cascade_and_some_have_knock_on():
    p = Processor()
    hits, total = [], 0
    for t, ev in build_s1(start=START):
        for tp, _k, o in p.handle(ev):
            if tp == "state.v1":
                for c in o["payload"].get("candidates") or []:
                    total += 1
                    assert {"minutes", "affected", "note"} <= set(c["cascade"])
                    if c["cascade"]["minutes"] > 0:
                        hits.append(c)
    assert total and hits
    assert all(c["cascade"]["affected"] for c in hits)


def test_ranking_breaks_ties_on_knock_on():
    p = Processor()
    for t, ev in build_s1(start=START):
        for tp, _k, o in p.handle(ev):
            if tp != "state.v1":
                continue
            ranked = sorted([c for c in o["payload"].get("candidates") or [] if c.get("rank")], key=lambda c: c["rank"])
            for a, b in zip(ranked, ranked[1:]):
                if a["lateness_min"] == b["lateness_min"]:
                    assert a["cascade"]["minutes"] <= b["cascade"]["minutes"]
