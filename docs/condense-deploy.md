# Deploying the transforms in Condense — status and runbook

Last updated: Sun 29 Nov 2026 (both transforms live; redeploys pending for the latest features).

## Status

> **29 Nov, 18:55 IST:** `fleet-sim-2` (Telematics, 3000 ms) deployed: 8 of 10 nodes, all Running, 0 errors.
>
> **29 Nov, 18:45 IST:** old `fleetpulse-processor` and `pulse-city` nodes deleted (7 of 10 used, 0 errors); open-meteo-feed
> 1.0.3 and partner-gateway 1.0.1 rolled out with reconnect/idempotence hardening; `fleet-sim-2` being added.
>
> **29 Nov, 18:25 IST:** the full pipeline runs in Condense: probe-telematics, fleetpulse-processor-v2 (1.0.6),
> pulse-city-v2 (1.0.2), open-meteo-feed (1.0.2, Input Connector), fleetpulse-quality, fleetpulse-notary (1.0.1) and
> partner-gateway (1.0.0, Output Connector). Every consumer group is STABLE with one Condense member. The old
> `fleetpulse-processor` and `pulse-city` nodes are in Error and must be deleted (9 of 10 slots used until then).
> The table below is the earlier history.

| Transform | Condense state | Consuming? |
|---|---|---|
| `fleetpulse-processor` | **v1.0.3 deployed and LIVE** (CPU 250m; batch coalescing + change suppression) in the Outliers workspace pipeline | **Yes.** Group `outliers_processor-v1` has 1 member (Condense), lag 0; app pill reads `Condense · live`, runtime `condense`. Root cause of the earlier 0 members: wrong `KAFKA_PASSWORD` value (fixed). |
| `probe-telematics` | **prebuilt Data Simulator (Telematics) deployed** → `outliers_raw.vehicle.v1`, 2000 ms | Input connector; processor v1.0.4 adapts + geofences it |
| `pulse-city` | **v1.0.0 deployed and LIVE** (Transform) | **Yes.** Group `outliers_pulse-city-v1` STABLE with 1 Condense member; its `pipeline.metrics` report `runtime: condense`; first live check: 707 in / 617 processed, a Lab GPS spoof produced `security.alert` + insurer request. The backend's in-process copy steps aside automatically. |

The local runner is now stopped. If Condense ever stops consuming, the app falls back by itself; to bridge manually run the identical processor locally against Condense Kafka
(`cd condense/fleetpulse-processor && set -a && . ../../.env && set +a && python -u main.py`); the header pill
labels this honestly (`Kafka · live` with runtime `kafka-runner`, or `Local failover`).

## What we learned

- **Workspace:** Condense console → Environments → Sandbox → **Open Sandbox** (must be your own click; it opens app.condense.io with your session). Workspace name: *Outliers*.
- **Applications** = custom transforms. Create Application → name + Python → a code-server (VS Code in the browser) opens. Workspace folder: `/home/condense/workspace`.
- **Getting code in:** the repo is public, so in the code-server terminal (command bar → `>Terminal: Create New Terminal`; keyboard shortcuts don't reach the iframe):
  ```bash
  rm -rf ~/fp-src && git clone -q --depth 1 https://github.com/SDP42/fleetpulse.git ~/fp-src
  cp -r ~/fp-src/condense/fleetpulse-processor/. ~/workspace/
  ```
  The code-server container can restart and lose `~/fp-src`; the workspace folder survives.
- **PyPI is not reachable** from Condense build servers or the code-server. Each transform therefore vendors
  `vendor/confluent_kafka-2.6.1-cp312-cp312-manylinux_2_28_x86_64.whl` (official wheel, sha256 in `vendor/README.md`)
  and the Dockerfile installs with `pip install --no-index --find-links vendor/`. Do not remove it.
- **The Kafka broker is reachable** from the code-server (`timeout 6 bash -c '</dev/tcp/20.219.168.118/9093'` → open;
  the first try once timed out). No Kafka variables are injected by Condense; we pass our own.
- **Variables** (left panel → Add/Edit ENVs). Types matter; choosing a type clears the value, so set type first, then type the value:

  | Name | Type | Value |
  |---|---|---|
  | `KAFKA_BOOTSTRAP_SERVERS` | String | broker `host:9093` (from `.env` `FP_KAFKA_BOOTSTRAP`) |
  | `KAFKA_SECURITY_PROTOCOL` | String | `SASL_PLAINTEXT` |
  | `KAFKA_SASL_MECHANISM` | String | `SCRAM-SHA-512` |
  | `KAFKA_USERNAME` | String | `outliers` |
  | `KAFKA_PASSWORD` | **Password** | paste from `.env` yourself (never commit, never paste in chat) |
  | `TOPIC_PREFIX` | String | `outliers_` |
  | `FP_RUNTIME` | String | `condense` (makes `pipeline.metrics` say runtime=condense) |
  | `title` | (built-in, locked) | leave as is |

  Check after saving that all rows are listed — one row was silently dropped once.
- **Publish:** Publish Application → *Version Control Not Connected* → Yes, Proceed → name, description (≤ 90 chars),
  Docker image = app name, version, **Publish as = Transform**. Later versions: choose **Update Existing**, pick the app, new version.
- **Deploy:** after *Build Complete*, fill **Title** (required) → Deploy Application → it appears on Pipelines.
  To roll a new version: Pipelines → click the node → **Edit** → version dropdown → Save.
- **Logs:** Pipelines → node → **Logs** (only stdout is shown; both `main.py` now log to stdout).

## Hard-won rules (29 Nov)

- **Limits:** at most **10 deployed connectors** per workspace (rulebook §07; more may disqualify) and, as observed, **5 drafts**
  (a 6th `createApplication` returns 400). Published apps count against neither. Drafts idle > 3 h are auto-deleted.
- **A published version carries the variable list of the draft it was published from.** A draft with no declared
  variables yields a version whose deploy form has only Title, so the container starts with no Kafka settings and
  shows `Error` with empty logs (stderr is not shown). Always declare the 8 variables in the draft before publishing:
  `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_USERNAME`, `TOPIC_PREFIX`, `FP_RUNTIME` (or `POLL_S` for open-meteo-feed),
  `KAFKA_SECURITY_PROTOCOL`, `KAFKA_SASL_MECHANISM`, and `KAFKA_PASSWORD` as type **Password** with no default.
- One draft can publish any application: `rm -rf /home/condense/workspace/*`, then
  `curl -sL https://raw.githubusercontent.com/SDP42/fleetpulse/main/scripts/condense-sync.sh | sh -s <transform-dir>`,
  then Publish → Update Existing → pick the app. Variables carry over from the draft.
- In code-server, open the terminal through the command bar (`>Terminal: Create New Terminal`); typing elsewhere can
  land in the built-in AI chat.

## Pending redeploys (do these next)

The repo is ahead of what runs in Condense. Until each redeploy, the Condense copy runs older code (and for pulse-city,
the in-process copy stands down, so new rules do not fire anywhere; `make smoke` warns).

| Transform | Redeploy adds | Check after deploy |
|---|---|---|
| `fleetpulse-processor` | Dashcam Vision (`vehicle.vision`, JUSTIFIED_BY_VISION), Charge Exchange (`exchange.fill` on workflow.v1) | `/exchange` shows EV-07 bidding during S1; `/safety` shows "justified by dashcam" chips |
| `pulse-city` | Golden-Hour crash response (`vehicle.impact` → `emergency.incident`, `emergency.yield`, ambulance + FNOL requests) | Scenario Lab → Crash → `/city` golden-hour panel; `make smoke` no longer warns |
| `fleetpulse-quality`, `fleetpulse-notary` | first deployment | their `pipeline.metrics` report `runtime: condense` on `/flow` |
| `open-meteo-feed`, `partner-gateway` | first deployment (input and output connector) | `/flow` sources/sinks read CONDENSE; Connectors KPI counts them |

The order and per-draft variable names come from `make condense-check` (reads `condense/connectors.json`). After each
deploy, set that connector's `status` to `deployed` in the manifest.

Steps for an existing transform (see "Upgrading a deployed transform" below): in the code-server terminal
`cd ~/fp-src && git pull`, copy the transform folder into the workspace, Publish → **Update Existing** with a new version,
then Pipelines → node → Edit → pick the version → Save. No new topics or variables are needed.

## Next steps

1. ~~Confirm the processor consumes~~ — done. If it ever stops: Pipelines → `fleetpulse-processor` → **Logs**. Expect `starting: bootstrap=… prefix='outliers_' runtime=condense` and then either `processor started` or `kafka error: …`.
   - Auth error → re-paste `KAFKA_PASSWORD` (Edit ENVs, Password type) and redeploy.
   - Bootstrap missing/None → re-add `KAFKA_BOOTSTRAP_SERVERS`.
   - Connection timeout → raise with Condense support (egress from deployed apps to the sandbox broker).
2. When it consumes: `curl -s localhost:8000/api/pipeline/live` shows `processor_members ≥ 1`, then **stop the local runner**
   so the Condense copy owns all partitions; the pill should read `Condense · live` (runtime `condense`).
3. ~~Deploy `pulse-city`~~ — done 28 Nov ~22:05 IST (v1.0.0). Steps used: new Application `pulse-city` (Python), copy `~/fp-src/condense/pulse-city/.`
   into the workspace, same 7 variables, publish as Transform, deploy. Its group is `outliers_pulse-city-v1`; the
   backend stops the in-process copy automatically once the deployed one reports metrics.
4. ~~Update README's connector table and `left.md` §1~~ — done.
5. Rotate the Kafka password after the event (it was shared in a chat).

### Notes from the pulse-city deployment (28 Nov)
- The Condense console redirects narrow windows to "Continue on Desktop"; use a window ≥ 1024 px wide.
- "Open Sandbox" opens a new tab and must be a real user click.
- In the variables panel, choosing a type clears that row's value; set the type first. Clicking outside the panel
  raises "Unsaved changes" — choose Cancel to keep your edits.

### Upgrading a deployed transform (done for v1.0.3)
Applications → card ⋯ → **Edit Application** → toggle the panel to open a terminal → re-clone and copy the folder →
**Publish Application → Update Existing** → pick the app, new version → wait for *Build Complete* → close the deploy
dialog → **Pipelines** → node → **Edit** → version dropdown → (optionally raise *Requests / Limits for CPU*, max 300m) → **Save**.
Do not use "Deploy Application" for an upgrade: it would add a second node and a second connector.

### Watch-outs
- Rules §07: *applications left in draft with no activity for more than 3 hours are deleted automatically.* Both apps
  show "In Drafts" in the Applications list although their versions are published and deployed. Keep the code in Git
  (it is) and re-check the Pipelines page before recording.
