# Condense pipeline guide: from three loose boxes to a connected, submission-ready pipeline

> **Status 29 Nov 2026: done.** All steps below are complete: 8 of 10 connectors running in the Outliers workspace, 0 errors
> ([README §4](../README.md#4-running-on-condense-proof)). Step 2 (canvas lines) is not possible for custom applications:
> Condense only draws edges from prebuilt connectors' direction-marked topic fields. Kept as the rebuild guide.

**Who this is for:** the teammate who builds the Condense pipeline by hand. You do not need to know the code. Follow
the steps in order, tick each box, and you will end with the pipeline picture we submit.

**Why we are doing this:** today the Condense canvas shows three boxes (`fleetpulse-processor`, `pulse-city`,
`probe-telematics`) with **no lines between them**. Condense draws a line only when it knows that one box writes a topic
another box reads. Our custom transforms pick their topics in code, so Condense never learns them. We will (1) tell
Condense the topics of every box, and (2) add more boxes so the picture shows the whole system.

> Never paste the Kafka password into chat, Slack, a screenshot or a file in Git. Type it only into the Condense
> "Password" field. If it leaks, tell the team so it can be rotated.

---

## 0. What you need before you start (5 minutes)

- [ ] A laptop browser window **at least 1024 px wide** (Condense hides itself on narrow windows).
- [ ] Access to the Condense workspace **Outliers** (Condense console → Environments → Sandbox → **Open Sandbox**; it
      must be your own click, it opens `app.condense.io` in a new tab).
- [ ] The private `.env` values from a teammate: `FP_KAFKA_BOOTSTRAP` (broker `host:port`), the Kafka username
      (`outliers`) and the password. Keep them in a password manager, not in a text file.
- [ ] `main` is pushed to GitHub (the Condense code editor copies code from it with `scripts/condense-sync.sh`).
- [ ] Run `make condense-check` on a laptop: it prints the deploy order, the variables each draft needs (names only)
      and fails if the plan breaks the 10-connector cap.

## 1. The target picture

When you are done, the Pipelines canvas should look like this (left to right):

```
 probe-telematics ─┐                                    ┌──► state.v1 ───────────────► (app)
 (Data Simulator)  ├──► raw.vehicle.v1 ─┐               │
 fleet-sim-2 ──────┘                    ├──► fleetpulse-processor ──► alerts.v1 ──► fleetpulse-notary ──► state.v1
 (Data Simulator)      raw.ops.v1 ──────┤   (stages A to F)    │                └──► urgent-filter (optional)
                       raw.infra.v1 ────┤                      ├──► rejected.v1 ──► fleetpulse-quality ──► state.v1 / alerts.v1
                       raw.context.v1 ──┴──► pulse-city ───────┴──► workflow.v1 ──► fleetpulse-notary
```

Nine boxes (with `open-meteo-feed` feeding `raw.context.v1` and `partner-gateway` reading `workflow.v1`), every box
connected, one connector slot spare. All topic names in Condense carry our team prefix: `outliers_raw.vehicle.v1`,
`outliers_state.v1` and so on. **Do not create new topics** except the optional one in step 7; we use 9 of the 10 allowed.

Each transform's exact topics are written down in a file next to its code, so you never have to guess:

| Box | Reads (input topics) | Writes (output topics) | File with the list |
|---|---|---|---|
| fleetpulse-processor | `outliers_raw.vehicle.v1`, `outliers_raw.ops.v1`, `outliers_raw.infra.v1`, `outliers_raw.context.v1` | `outliers_state.v1`, `outliers_alerts.v1`, `outliers_rejected.v1`, `outliers_workflow.v1` | `condense/fleetpulse-processor/topology.json` |
| pulse-city | `outliers_raw.vehicle.v1`, `outliers_raw.context.v1` | `outliers_alerts.v1`, `outliers_workflow.v1`, `outliers_state.v1` | `condense/pulse-city/topology.json` |
| fleetpulse-quality (new) | `outliers_rejected.v1`, `outliers_state.v1` | `outliers_state.v1`, `outliers_alerts.v1` | `condense/fleetpulse-quality/topology.json` |
| fleetpulse-notary (new) | `outliers_alerts.v1`, `outliers_workflow.v1` | `outliers_state.v1` | `condense/fleetpulse-notary/topology.json` |
| probe-telematics | (Condense generates data) | `outliers_raw.vehicle.v1` | already deployed |

## 2. Make the existing boxes show their topics (draws the first lines)

Do this for `fleetpulse-processor` first, then `pulse-city`.

1. [ ] Open **Pipelines**. Click the `fleetpulse-processor` box. Click **Edit**.
2. [ ] Look in the edit panel for fields named like **Input topic(s)** / **Output topic(s)** (they may also be called
       *Source*, *Sink*, *Subscribe* or *Publish*). If you see them:
       - set the inputs to the four `outliers_raw.*` topics from the table above;
       - set the outputs to the four topics from the table above;
       - click **Save**. Lines should appear on the canvas.
3. [ ] If the edit panel has **no topic fields**, open the **ASK VAPR** assistant (bottom-right of the Condense page)
       and type exactly: *"How do I declare the input and output topics of a custom transform application so the
       pipeline canvas draws connections to other connectors?"* Follow its answer. If it tells you the variable names
       Condense injects (for example something like `KAFKA_SOURCE_TOPIC`), write them in the team chat: our code
       already accepts an `INPUT_TOPICS` variable with a comma-separated list, and a developer can map Condense's name
       to it in five minutes.
4. [ ] Whatever the method, also add this environment variable on the box (left panel → Add/Edit ENVs, type
       **String**, set the type first and then the value, because choosing a type clears the value):
       `INPUT_TOPICS` = `raw.vehicle.v1,raw.ops.v1,raw.infra.v1,raw.context.v1` (for pulse-city:
       `raw.vehicle.v1,raw.context.v1`). It does not change behaviour (those are the defaults); it makes the wiring
       explicit and visible in the box's settings.
5. [ ] Save. Check the box still shows a green dot. If it turned red: Pipelines → box → **Logs**. Most problems are a
       dropped variable; re-open Edit ENVs and check every row is still there.

## 3. Deploy the new transform `fleetpulse-quality` (data-quality watchdog)

It reads the dead-letter topic and raises an alert the moment a data source starts sending a new kind of bad data.

1. [ ] **Applications** → **Create Application** → name `fleetpulse-quality`, language **Python**. A code editor (VS
       Code in the browser) opens.
2. [ ] Open a terminal in it: click the command bar at the top, type `>Terminal: Create New Terminal`, press Enter
       (keyboard shortcuts do not reach the editor, use the command bar).
3. [ ] Paste these two lines into the terminal and press Enter after each:
       ```bash
       rm -rf /home/condense/workspace/*
       curl -sL https://raw.githubusercontent.com/SDP42/fleetpulse/main/scripts/condense-sync.sh | sh -s fleetpulse-quality
       ```
4. [ ] Check the file list on the left now shows `main.py`, `Dockerfile`, `requirements.txt`, `topology.json`, a
       `fleetpulse_quality` folder and a `vendor` folder (the `vendor` folder holds the Kafka library because Condense
       cannot download from the internet; never delete it).
5. [ ] Add the environment variables (left panel → Add/Edit ENVs). Set the **type first**, then type the value:

       | Name | Type | Value |
       |---|---|---|
       | `KAFKA_BOOTSTRAP_SERVERS` | String | the broker `host:9093` from `.env` |
       | `KAFKA_SECURITY_PROTOCOL` | String | `SASL_PLAINTEXT` |
       | `KAFKA_SASL_MECHANISM` | String | `SCRAM-SHA-512` |
       | `KAFKA_USERNAME` | String | `outliers` |
       | `KAFKA_PASSWORD` | **Password** | type it yourself |
       | `TOPIC_PREFIX` | String | `outliers_` |
       | `FP_RUNTIME` | String | `condense` |
       | `INPUT_TOPICS` | String | `rejected.v1,state.v1` |

       After saving, re-open the panel and check **all 8 rows** are there (one row was silently dropped once before).
6. [ ] **Publish Application** → *Version Control Not Connected* → **Yes, Proceed** → name `fleetpulse-quality`,
       description `Data-quality scorecards and schema-drift alerts from the dead-letter stream`, Docker image
       `fleetpulse-quality`, version `1.0.0`, **Publish as = Transform**.
7. [ ] Wait for **Build Complete**. Fill **Title** = `fleetpulse-quality` → **Deploy Application**.
8. [ ] On **Pipelines**, the new box appears. Set its topics exactly as in step 2 (inputs `outliers_rejected.v1`,
       `outliers_state.v1`; outputs `outliers_state.v1`, `outliers_alerts.v1`).
9. [ ] Open its **Logs**. You should see `starting: ... inputs=['outliers_rejected.v1', 'outliers_state.v1'] runtime=condense`.

## 4. Deploy the new transform `fleetpulse-notary` (tamper evidence)

It hashes every alert and partner request and seals them into a chain of checkpoints.

Repeat step 3 exactly, with these changes:
- [ ] Application name, image and title: `fleetpulse-notary`; description `Merkle-sealed, hash-chained checkpoints over every decision record`.
- [ ] Sync line: `... | sh -s fleetpulse-notary`
- [ ] `INPUT_TOPICS` = `alerts.v1,workflow.v1`
- [ ] Topics on the box: inputs `outliers_alerts.v1`, `outliers_workflow.v1`; output `outliers_state.v1`.

## 4b. Deploy the two edge connectors: `open-meteo-feed` (input) and `partner-gateway` (output)

Same steps as section 3; they are Python apps published as **Transform** (Condense has no separate type for custom
sources and sinks). Both send a `pipeline.metrics` heartbeat on `state.v1` every 20 s, so `/flow` shows them as
**CONDENSE** once they run.

- [ ] `open-meteo-feed`: sync line `... | sh -s open-meteo-feed`; variables = the 7 base ones plus `POLL_S` = `300`
      (no `INPUT_TOPICS`); topics on the box: output `outliers_raw.context.v1`. Logs: `published 2 observations`.
- [ ] `partner-gateway`: sync line `... | sh -s partner-gateway`; the 7 base variables only (optional
      `PARTNER_WEBHOOKS` = JSON of `party → https URL`; without it the gateway runs dry-run and logs each delivery);
      topics on the box: input `outliers_workflow.v1`. Logs: `deliver party=insurer ... status=dry-run`.

**Drafts (max 5, idle drafts deleted after 3 h).** Reuse one draft for every new app: clear the workspace, run the
sync line for the next connector, Publish → *Create New* for a first version (or *Update Existing*). The draft's
variable list is copied into every version published from it, so declare all variables in the draft first.

## 5. Add a second Data Simulator (more realistic input)

1. [ ] **Pipelines** → **+ Add** (top right) → find the prebuilt **Data Simulator** connector (same kind as
       `probe-telematics`).
2. [ ] Pick a device profile that is **not** the one `probe-telematics` uses (for example an EV / battery or fleet
       profile if offered; otherwise the same Telematics profile is fine).
3. [ ] Name it `fleet-sim-2`, output topic `outliers_raw.vehicle.v1`, interval **3000 ms** (keep it slow; stage B
       geofences foreign coordinates and dead-letters them as `OUT_OF_REGION`, which is useful for the quality box).
4. [ ] Deploy. A line from `fleet-sim-2` to `raw.vehicle.v1` and on into `fleetpulse-processor` should appear.

## 6. Check the whole thing works (10 minutes)

1. [ ] Every box shows a **green** dot on the canvas, and the counters at the top read like `0 · 6 · 0 · 0 · 0`
       (six running, zero failing).
2. [ ] On a laptop with the repo, run the app in Kafka mode (`FP_MODE=kafka` in `.env`, see the README) and open
       `http://localhost:5173/flow`. The four transform boxes should say **CONDENSE** (not IN-PROCESS).
3. [ ] Open `/quality`, press **Inject malformed batch**: within ~10 s the scorecard counts the rejects and schema-drift
       alerts appear (they came from the Condense box).
4. [ ] Open `/notary`: new checkpoints appear every ~15 s, sealed by `fleetpulse-notary@condense`, and **Event log** and
       **Your browser** both show a green tick.

## 7. Optional: urgent-alert filter (uses our 10th, spare topic)

Only if Condense offers a prebuilt **Filter** / **Alert** utility connector.
1. [ ] Create topic `outliers_alerts.urgent.v1` (Topics → Create). This is the last topic we are allowed.
2. [ ] Add the utility: input `outliers_alerts.v1`, condition `payload.severity == "urgent"` (or the closest form the
       utility offers), output `outliers_alerts.urgent.v1`. Name it `urgent-filter`.
3. [ ] Set its `status` in `condense/connectors.json` and run `make condense-check` (9 of 10).

## 8. Take the submission picture

1. [ ] Pipelines page, browser window **1600 px wide or more**, zoom so every box is visible, close the VAPR chat.
2. [ ] Drag boxes so the lines flow left to right in the order of the target picture (inputs left, processor middle,
       quality / notary right). Avoid lines crossing boxes.
3. [ ] Screenshot the whole canvas (Windows: `Win + Shift + S`; Mac: `Cmd + Shift + 4`). Save it as
       `docs/images/condense-pipeline.png` and send it to the team; a developer will link it from the README.
4. [ ] Also export our own live diagram: open `/flow` in the app → **Export PNG**. That file shows the same system with
       live message rates and is a good second image for the submission.

## If something goes wrong

| You see | Do this |
|---|---|
| Box red, logs say `auth` or `SASL` | Re-type `KAFKA_PASSWORD` (type **Password**), save, redeploy. |
| Logs say bootstrap `None` | `KAFKA_BOOTSTRAP_SERVERS` row got dropped: add it again. |
| Build fails on `pip install` | The `vendor` folder is missing: redo the `cp -r` line. |
| No lines on the canvas after setting topics | Topic names must match exactly, including the `outliers_` prefix and the `.v1`. |
| App shows IN-PROCESS for a box that is deployed | The box has not published metrics in 30 s: check its logs; the app falls back automatically and says so. |
| App left in "draft" for hours | Condense deletes drafts idle for 3 hours (rules §07). Code is safe in Git; republish. |

When you finish, tick the boxes in this file in a commit, so the team knows the pipeline matches the picture.
