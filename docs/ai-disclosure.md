# AI disclosure (rules §8, §10)

## Tools used to build FleetPulse
| Tool | What it produced | How it was checked |
|---|---|---|
| Claude Code (Anthropic) | Code and documentation in this repository during the build window | Automated tests, live API runs, browser screenshots, manual review of outputs; several bugs found this way and fixed in separate commits |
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
