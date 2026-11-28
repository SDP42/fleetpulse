# ADR-008 · Claude tool-runner copilot with an offline fallback

**Context.** The copilot must answer from live evidence (trip state, SQL, playbook, replays), and those
tools live in-process next to the database.

**Decision.** Claude (`claude-opus-5-5`, adaptive thinking, effort `medium`, server-side refusal
fallbacks) via the Anthropic SDK tool runner, hosted in the backend; eight read-only tools. Without
credentials, a deterministic planner calls the same tools and labels its answers.

**Alternatives.** Managed Agents (Anthropic-hosted loop) — rejected here because every tool needs the
local live database; a plain prompt without tools — rejected because it would invent numbers.

**Consequences.** The copilot can explain but never act; tool traces are shown in the UI.
