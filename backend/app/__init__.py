"""FleetPulse application backend (FastAPI)."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# Make the Condense processor and generator packages importable for local (in-process) mode.
for _p in (ROOT / "condense" / "fleetpulse-processor", ROOT / "generator"):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))
