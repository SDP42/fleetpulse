# Monsoon waterlogging crowd-sensing

**Problem.** Mumbai underpasses flood within minutes; fleets and the city learn too late.

**How** (`hazard.py`, inside the stream). Every van is a speed probe. If ≥3 distinct vehicles crawl below
30 % of a hotspot's baseline within 5 minutes, the hotspot opens a `city.hazard_opened` event; a rain-gauge
reading ≥20 mm/h raises confidence. It clears when no vehicle crawled there in the last minute and two
pass freely. Trips routed through it get `WATERLOGGING_HAZARD`, slower ETA and an alternate-route option.

**Privacy.** The city feed carries counts and averages only. Partner-fleet probes are anonymised.

**Tests.** `test_fleet_crowd_senses_waterlogging_and_flags_routed_trip`, `test_hazard_clears_when_traffic_flows_again`.
