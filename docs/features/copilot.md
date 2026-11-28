# Ops copilot (agentic RAG + SQL)

An agent that answers dispatcher questions from live evidence and **never acts** (ADR-008).

**Tools.** `fleet_overview`, `trip_details`, `run_sql` (single read-only SELECT on a read-only SQLite
connection, auto-LIMIT, write keywords blocked), `search_playbook` (hybrid RAG), `what_if`,
`evidence_pack`, `vehicle_health` (rules + ML + warranty), `public_chargers` (OSM).

**Engines.** With `ANTHROPIC_API_KEY`: Claude Opus 5.5 via the SDK tool runner decides which tools to call
(agentic RAG — retrieval is a tool the model chooses). Without credentials: a deterministic planner routes
the question to the same tools and labels its answers "offline-planner".

**Retrieval.** Contextual section chunks → TF-IDF + `BAAI/bge-small-en-v1.5` embeddings → reciprocal-rank
fusion (ADR-009). 7/7 paraphrased test questions retrieve the right SOP first.

**UI.** "Ask FleetPulse" shows answers with cited sources and an expandable tool-call trace.
