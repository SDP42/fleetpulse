"""Driver voice reports: free-speech (English / Hindi / Hinglish) → intent → the same pipeline as a tapped report.

Speech-to-text runs in the driver's browser (Web Speech API, no key). Here we only classify the transcript with
transparent keyword rules (auditable, works offline), then route it: road / bay / flood / vehicle reports enter the
stream as evidence; people-facing ones (running late, customer absent, accident, low battery) open a Command issue.
"""
from __future__ import annotations

import re

INTENTS: list[tuple[str, str, list[str]]] = [
    # (intent, label, keywords)
    ("accident", "Accident / collision", ["accident", "collision", "crash", "hit", "takkar", "durghatna"]),
    ("flooding", "Water-logging on the road", ["flood", "water", "waterlog", "paani", "pani", "bhar gaya", "submerged"]),
    ("road_blocked", "Road blocked / jam", ["jam", "traffic", "blocked", "block", "closed", "band hai", "diversion", "morcha", "rally"]),
    ("bay_full", "Loading bay full", ["bay full", "bay is full", "dock full", "no bay", "jagah nahi", "parking full", "queue at bay"]),
    ("low_battery", "Battery running low", ["battery low", "low battery", "charge", "charging", "range", "battery kam"]),
    ("vehicle_issue", "Vehicle problem", ["tyre", "tire", "puncture", "engine", "overheat", "garam", "brake", "smoke", "noise",
                                          "warning light", "breakdown", "gaadi kharab", "won't start"]),
    ("customer_absent", "Customer not available", ["customer not", "not available", "no one", "nobody", "door locked", "ghar pe nahi",
                                                   "phone not", "not picking", "absent"]),
    ("running_late", "Running late", ["late", "delay", "der", "slow", "stuck"]),
]
STREAM_KINDS = {"road_blocked", "bay_full", "flooding", "vehicle_issue"}
REPLIES = {
    "accident": "Accident logged. Dispatch has been alerted as urgent. Are you safe? If anyone is hurt, call 112.",
    "flooding": "Thanks. Water-logging reported at your location. Other vans will be routed around it once confirmed.",
    "road_blocked": "Road block reported. Dispatch will see a recovery option shortly.",
    "bay_full": "Bay full reported. I'm asking dispatch for another bay.",
    "low_battery": "Low battery noted. Dispatch can see the nearest free chargers for you.",
    "vehicle_issue": "Vehicle issue logged for the workshop. Pull over safely if anything feels wrong.",
    "customer_absent": "Customer not available noted. Dispatch will contact the customer and tell you where to leave it.",
    "running_late": "Delay noted. The customer will get an updated window.",
    "unknown": "I couldn't tell what happened. Please say it again, for example: road blocked, bay full, or puncture.",
}


def classify(text: str) -> dict:
    t = " " + re.sub(r"\s+", " ", text.lower()) + " "
    scores = []
    for intent, label, kws in INTENTS:
        hits = [k for k in kws if k in t]
        if hits:
            scores.append((len(max(hits, key=len)) + len(hits), intent, label, hits))
    if not scores:
        return {"intent": "unknown", "label": "Not understood", "matched": [], "confidence": 0.0}
    scores.sort(reverse=True)
    s, intent, label, hits = scores[0]
    return {"intent": intent, "label": label, "matched": hits, "confidence": round(min(0.95, 0.5 + 0.1 * s), 2)}
