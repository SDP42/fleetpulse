import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
for p in (ROOT / "condense" / "fleetpulse-processor", ROOT / "condense" / "pulse-city", ROOT / "condense" / "fleetpulse-quality",
          ROOT / "condense" / "fleetpulse-notary", ROOT / "generator", ROOT):
    sys.path.insert(0, str(p))
