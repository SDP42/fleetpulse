# FleetPulse documentation

Everything we built, **how** we built it and **why** we chose it. Written during the Configure 2026 build
window so judges, teammates and future maintainers can audit every decision.

| Start here | |
|---|---|
| **[Submission report (PDF, 25 pages)](submission/FleetPulse-Submission.pdf)** | **Designed A4 report: problem, Condense and Kafka, every persona with live screens, feature deep-dives, judging criteria; built by `submission/build_pdf.mjs`** |
| **[Demo video](https://youtu.be/FaheiiMyM7Y)** ([MP4](https://github.com/SDP42/fleetpulse/releases/download/v1.0.0/FleetPulse-Demo-Outliers.mp4)) | **4:53 pitch-style demo; built by `video/` (script, VO, live Playwright clips, compose)** |
| **[Submission write-up](WRITEUP.md)** | **Problem, solution, Condense use, stack, challenges, limitations, next steps** |
| [Architecture diagram](images/architecture.png) | The submission diagram ([SVG](images/architecture.svg)) |
| [Condense deploy runbook](condense-deploy.md) | Live status, hard-won rules (drafts, variables, caps), redeploy steps |
| **[Complete explainer](EXPLAINER.md)** | **What the hackathon asks, the problem, our solution and every feature in plain language** |
| **[v2 plan](next/MASTER_PROMPT.md)** | The v2 brief: [ideation](next/IDEATION.md), [UI/UX spec](next/UI-UX-SPEC.md), [ideation round 2](next/IDEATION-2.md), [visual research](next/VISUAL-RESEARCH.md), [adjacent problems & open data](next/RESEARCH-ADJACENT.md) |
| **[Condense pipeline guide](CONDENSE-PIPELINE-GUIDE.md)** | **Step by step: wire every Condense connector so the canvas shows the whole pipeline (submission image)** |
| [Feature plan](next/FEATURE-PLAN.md) | Audit of Condense and Kafka use, gaps, and the ordered feature list for the final day |
| [Design system](../DESIGN.md) | The glass-cockpit visual system: tokens, type, components, rules ([redesign brief](next/FRONTEND-REDESIGN-PROMPT.md)) |
| [Build log](build-log.md) | Chronological journal of the 48-hour build, linked to commits |
| [Architecture](architecture.md) | Data flow, Kafka topic budget, connector budget ([connectors.json](../condense/connectors.json)) |
| [Event contracts](event-contracts.md) | Envelope and payload schemas |
| [Decisions (ADRs)](decisions/README.md) | Why each major technical choice was made, with alternatives |
| [Features](features/README.md) | One explainer per feature: problem → how it works → limits |
| [API reference](api.md) | Every REST/WebSocket endpoint |
| [Data & licenses](data.md) | Synthetic data design, data-quality rules, open data used |
| [Testing & evaluation](testing.md) | What is tested, model metrics, how to reproduce |
| [AI disclosure](ai-disclosure.md) | Which AI tools and models were used, and how output was verified |
| [Ecosystem research](ecosystem-research.md) | Who works with whom, and the manual work we remove |
| [Playbook](playbook/) | Dispatcher SOPs used by the RAG copilot |
| [ML metrics](ml/metrics.json) | Held-out evaluation output |

**Honesty rule for all docs:** every number comes from synthetic data or a cited source; anything
simulated or mocked is labeled as such.
