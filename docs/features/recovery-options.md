# Recovery options & hard constraints

For a trip at risk the engine enumerates: continue/wait, alternate route, alternate bay, each charging
station, and each backup vehicle. **Hard constraints run before ranking**:

| Check | Rejects when |
|---|---|
| RESERVE | arrival SoC < 10 % (also rejects a faster option — energy wins) |
| HEALTH_CLEAR | backup has sustained temperature, vibration or fault codes |
| AVAILABLE | backup is on another trip |
| ZONE_FRESH / VEHICLE_FIT | bay feed stale or vehicle too long for the bay |
| STATION_AVAILABLE / REACHABLE / CONNECTOR | charger offline/stale, unreachable above reserve, incompatible |

Feasible options are ranked by projected lateness, then extra km + wait; rejected ones stay visible with
the failed check and its detail ("✕ RESERVE — arrival 9.9 % vs reserve 10 %"). Options expire after 60 s.

**Canonical result (S1).** Handoff to EV-02 ranks first and is on time; V-03 is rejected for health;
"wait" is rejected for breaking reserve.
