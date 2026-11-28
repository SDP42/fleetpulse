"""pulse-city — the second Condense custom transform: city packs on the same raw topics.

Rules (all in `engine.py`, each unit-tested):
  flood.risk      rain × tide × probe-speed collapse per low-lying hotspot, with hysteresis → alerts + city partner
  security.alert  Cargo Shield: GPS physics (teleport / impossible speed / frozen fix), stationary energy drain, night stop
  welfare.heat    heat + air exposure while stopped (driver likely outside the cab) → cool-down advisory
  welfare.duty    continuous driving without a ≥10 min break → break advisory (never a medical claim)
"""
VERSION = "pulse-city-0.1"
