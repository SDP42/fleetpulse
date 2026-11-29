# AI disclosure (rules §8, §10)

## Tools used to build FleetPulse
| Tool | What it produced | How it was checked |
|---|---|---|
| Claude Code (Anthropic) | Code and documentation in this repository during the build window | Automated tests, live API runs, browser screenshots, manual review of outputs; several bugs found this way and fixed in separate commits |
| Claude Code subagents (Anthropic) | Research notes in `docs/next/` (IDEATION-2, VISUAL-RESEARCH, RESEARCH-ADJACENT): idea ranking, licence checks, MapLibre/deck.gl API checks | Claims spot-checked against the live APIs and style files; licences re-read before any source was used |
| OpenAI Codex | The pre-window static frontend prototype (`frontend/`, excluding `frontend/live/`) | Disclosed in `frontend/REUSE.md` |

## AI and ML inside the product
| Component | Model | Notes |
|---|---|---|
| Ops copilot | Claude Opus 5.5 via Anthropic API (optional) | Read-only tools; refusal fallback enabled; offline planner without credentials |
| Retrieval | BAAI/bge-small-en-v1.5 (MIT) + TF-IDF | Local ONNX inference via fastembed |
| ETA correction | HistGradientBoosting (scikit-learn) | Trained on synthetic labeled scenarios |
| Late classifier | MLP neural network (scikit-learn) | Same data; AUC reported on held-out seeds |
| Health anomalies | IsolationForest (scikit-learn) | Trained on synthetic normal telemetry |

No event credentials, other teams' code or personal data were given to any AI tool.

## v2 work (28–29 Nov)
Claude Code also helped write the v2 surfaces: pipeline metrics and status, City Twin (deck.gl), Pipeline X-Ray, partner
fan-out in the transform, the seven sandbox clones, Ecosystem Theatre, the three.js Condense core, ⌘K and recording mode.
Each slice was checked with the test suite (`pytest`), a production build, and screenshots at 1440×900 and 375×812 before
its commit. Bugs found this way are fixed in separate commits (for example the OpenMP CPU starvation and the WebSocket
replay latency).

## Final day (29 Nov): Condense deployment and submission docs
Claude Code drove the Condense console through the in-app browser to publish and deploy `open-meteo-feed` and
`partner-gateway`, roll them to hardened versions, delete two superseded nodes and add the second Data Simulator. A team
member pasted the Kafka password into every deploy form; the AI never typed or saw it. Each step was verified on Kafka
(consumer groups, `pipeline.metrics` heartbeats, record counts). It also wrote `condense/connectors.json`,
`scripts/condense_check.py`, the edge-connector tests, the architecture diagram and this round of documentation.
Condense's built-in assistant (VAPR) was asked how the pipeline canvas draws edges; its answer is summarised in the README.

