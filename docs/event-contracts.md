# Event contracts (schema_version 1.0)

## Common envelope

```json
{
  "schema_version": "1.0",
  "event_id": "E184",
  "event_type": "vehicle.ev",
  "event_time": "2026-11-28T04:30:00Z",
  "ingested_at": "2026-11-28T04:30:01Z",
  "source": "synthetic-generator",
  "run_id": "R1",
  "entity_id": "EV-07",
  "vehicle_id": "EV-07",
  "trip_id": "TR-09",
  "delivery_id": "DL-17",
  "trace_id": "T184",
  "payload": {}
}
```

Rules: timestamps are UTC RFC 3339; `ingested_at` is set at the Condense boundary; missing
measurements are `null`, never silently zero; IDs are synthetic.

## Input payloads

| event_type | payload |
|---|---|
| `vehicle.gps` | lat [-90,90], lon [-180,180], speed_kph ≥0, segment_id, heading |
| `vehicle.health` | profile_id, engine_temp_c, rpm, vibration_rms_g, aux_voltage_v, fault_flags[] |
| `vehicle.ev` | soc_pct [0,100], usable_kwh >0, battery_temp_c, kwh_per_km >0, soh_pct?, soh_source |
| `driving.event` | kind (harsh_brake/harsh_accel/overspeed), severity [0,1], segment_id |
| `delivery.plan` | delivery_id, trip_id, deadline (UTC), remaining_km ≥0, service_min ≥0, stops[] |
| `delivery.status` | delivery_id, status (planned/en_route/arrived/completed), stop_seq |
| `road.status` | segment_id, mean_speed_kph, baseline_speed_kph >0, distinct_vehicles ≥0 |
| `zone.status` | zone_id, capacity, occupied, held, expected_wait_min, state_version |
| `charger.status` | station_id, connector_type, total_ports, occupied_ports, queue_count, effective_kw |
| `action.review` | request_id, case_id, candidate_id, action, expected_version, actor_alias |

## Output payloads

New inputs (event types on existing topics, no new topic): `vehicle.vision` on `P.raw.vehicle.v1` (label, confidence
0-1, model; synthetic), `vehicle.impact` on `P.raw.vehicle.v1` (g_peak 0-50, airbag, lat, lon).

* `trip.state` (on `P.state.v1`): eta, slack_min, arrival_soc_pct, risk {R, D,H,E,C,L,S}, band,
  reason_codes[], candidates[], freshness, parent_event_ids[], rule_version.
* `alert.opened` / `alert.updated` / `alert.resolved` (on `P.alerts.v1`): alert_id, severity, score,
  reason_codes, lifecycle_status.
* `rejected` (on `P.rejected.v1`): source_event_id, error_code, reason, sanitized summary.
* `quality.scorecard` (on `P.state.v1`, from fleetpulse-quality): seq, window_s, inputs_total, rejected_total,
  reject_rate, overall_health (0-100), sources[] {source_event_type, rejected_total, rejected_window, reasons{code: n},
  health, drifting}, recent_drift[].
* `quality.drift` (on `P.alerts.v1`, from fleetpulse-quality): drift_id, source_event_type, error_code,
  kind (`first_failure` | `new_error_code` | `new_payload_shape`), severity (`high` | `monitor`), summary,
  payload_keys[], sample_event_id.
* `ledger.checkpoint` (on `P.state.v1`, from fleetpulse-notary): seq, count, merkle_root, prev_hash, hash
  (SHA-256 of `seq|merkle_root|prev_hash|count`), leaves[] {event_id, topic, event_type, leaf (SHA-256 of canonical
  JSON: sorted keys, `,` and `:` separators, UTF-8)}, sealed_by, algorithm.
* `exchange.fill` (on `P.workflow.v1`, key `exchange:{vehicle_id}`, from fleetpulse-processor): vehicle_id, trip_id,
  arr_soc, slack_min, priority, rank, station_id, wait_min, price_per_kwh, tod_multiplier, fcfs {station_id, wait_min,
  late_min}, book_size, late_min_saved_vs_fcfs. Emitted only when a vehicle's match changes.
* `emergency.incident` (on `P.alerts.v1`, from pulse-city): incident_id, vehicle_id, g_peak, hospital, golden_hour
  {dispatch_min, ambulance_eta_min, to_hospital_min, within_golden_hour, deadline}, corridor[].
* `emergency.yield` (on `P.alerts.v1`, from pulse-city): incident_id, vehicle_id, distance_km, advice.
* `agent.turn` (on `P.workflow.v1`, from the War Room): trip_id, role, text, evidence[], vote.
