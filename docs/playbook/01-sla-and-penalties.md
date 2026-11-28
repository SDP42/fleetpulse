# SLA and penalty policy (synthetic demo policy)

## Delivery promise
Each delivery has a completion promise (deadline). A delivery is late when projected completion is after the promise.
Grace period: 5 minutes. Deliveries completed within the grace period are recorded as on time.

## Penalty attribution
Late minutes are attributed to a party before any penalty is applied:
- Road network congestion confirmed by at least three distinct vehicles is treated as an external cause (force majeure) and carries no carrier penalty.
- Loading-bay waiting caused by an occupied bay at the consignee site is attributed to the consignee.
- Energy planning failures (charging stops, vehicle below reserve) and vehicle-condition issues are attributed to the carrier.
- Time spent executing a dispatcher-approved recovery action is mitigation and is not penalised.
Penalty rate: 1% of freight value per carrier-attributable late minute, capped at 20%.

## Disputes
A dispute must include a sealed evidence pack with time-ordered events, the attribution table and the integrity digest.
