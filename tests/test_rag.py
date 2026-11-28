"""Retrieval quality on paraphrased dispatcher questions (top-1 must hit the right playbook file)."""
import pytest

import backend.app  # noqa: F401  (sets import paths)
from backend.app.ai import rag

CASES = [
    ("who is responsible when the unloading spot at the customer is full", "01-sla-and-penalties.md"),
    ("can I approve a plan that arrives below reserve?", "02-energy-and-charging.md"),
    ("can I send a van that will be nearly empty on battery?", "02-energy-and-charging.md"),
    ("is a harsh brake proof the driver is bad", "05-safety-review.md"),
    ("flooded underpass what do we do", "06-monsoon-and-city.md"),
    ("which vehicle can stand in as a backup for a late delivery", "03-vehicle-health-and-reassignment.md"),
    ("the bay sensor has not updated for a while", "04-loading-bays.md"),
]


@pytest.mark.parametrize("q,source", CASES)
def test_top1_retrieval(q, source):
    assert rag.search(q, k=3)[0]["source"] == source
