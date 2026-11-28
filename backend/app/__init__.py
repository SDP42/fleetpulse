"""FleetPulse application backend (FastAPI)."""
import os
import sys

# Predictions here are one row at a time: OpenMP/BLAS thread pools only add spin-waiting. Left at the default they
# spun on every core and starved the API (measured: /api/runs/current/fleet 22 s → see build log). Set before any
# numpy / scikit-learn import.
for _k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(_k, "1")
os.environ.setdefault("KMP_BLOCKTIME", "0")
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# Make the Condense processor and generator packages importable for local (in-process) mode.
for _p in (ROOT / "condense" / "fleetpulse-processor", ROOT / "condense" / "pulse-city", ROOT / "condense" / "fleetpulse-quality",
           ROOT / "condense" / "fleetpulse-notary", ROOT / "generator"):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))
