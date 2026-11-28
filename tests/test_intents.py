"""The assistant's offline intent engine understands rephrased, misspelled and Hinglish questions it never saw."""
import pytest

from backend.app.ai import intents

CASES = [
    ("whats the most screwed up delievry rn", "top_risk"),
    ("tell me the delivery I should worry about most", "top_risk"),
    ("which drop is going to blow its deadline", "top_risk"),
    ("how come DL-17 is running behind", "trip_why"),
    ("by when does DL-17 reach the customer", "trip_eta"),
    ("can we still save DL-53", "recommend"),
    ("suppose we decided 4 minutes sooner on TR-09", "what_if"),
    ("are we keeping our promises today", "late_count"),
    ("gaadi V-03 theek hai kya", "vehicle_health"),
    ("any trucks about to die on us", "pull_list"),
    ("battery kitna bacha hai EV-07 mein", "battery"),
    ("roads underwater anywhere?", "flood"),
    ("any dock free at the hub", "bays"),
    ("is the condense thing actually running", "pipeline"),
    ("prove nobody edited the alerts", "tamper"),
]


@pytest.mark.parametrize("q,want", CASES)
def test_paraphrases_reach_the_right_intent(q, want):
    assert intents.classify(q)[0][0] == want


def test_nonsense_falls_below_the_confidence_floor():
    assert intents.classify("purple monkey dishwasher")[0][1] < intents.FLOOR


def test_entities_are_normalised():
    e = intents.entities("why is dl17 late on ev07, what if 3 min earlier on tr 9")
    assert e["delivery"] == "DL-17" and e["vehicle"] == "EV-07" and e["minutes"] == 3.0
