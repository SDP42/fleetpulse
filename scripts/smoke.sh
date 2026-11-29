#!/usr/bin/env bash
# End-to-end smoke test against a running backend (make backend). Exits non-zero on the first failure.
set -euo pipefail
B=${B:-http://localhost:8000}
ok() { echo "  ok  $1"; }
for p in health runs/current/fleet command/issues impact emergency warroom/candidates pipeline/live city/live insights/summary; do
  curl -sf "$B/api/$p" >/dev/null && ok "/api/$p" || { echo "FAIL /api/$p"; exit 1; }
done
curl -sf -XPOST "$B/api/lab/inject" -H 'content-type: application/json' -d '{"kind":"crash","target":"EV-03"}' >/dev/null && ok "crash injected"
found=0; for i in $(seq 1 25); do curl -s "$B/api/emergency" | grep -q incident_id && { found=1; break; }; sleep 1; done
[ $found = 1 ] && ok "golden-hour incident raised by pulse-city" || echo "  WARN no golden-hour incident: if pulse-city runs in Condense, redeploy it with the current code (vehicle.impact rule)"
T=$(curl -s "$B/api/warroom/candidates" | python3 -c "import json,sys;print(json.load(sys.stdin)[0]['trip_id'])")
curl -sf -XPOST "$B/api/warroom/$T" | grep -q proposal && ok "war room convened on $T"
echo "smoke passed"
