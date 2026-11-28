# Contributing to FleetPulse

Thanks for your interest. FleetPulse is a hackathon project (Configure 2026) that we keep in a state anyone can run,
read and extend.

## Ground rules
- **Synthetic data only.** Never add real vehicle data, personal data, plates or customer names.
- **No secrets in Git.** Kafka credentials and API keys live in a private `.env` (see `.env.example`). Run
  `git log -p | grep -iE "password|secret|api_key"` before you push.
- **Honest labels.** Anything simulated, sandboxed or estimated is labelled as such in the UI and the docs.
- **New event types, not new topics.** The Condense workspace allows 10 topics and we use 9.

## Set up
```bash
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt
cd landing && npm install
```
Run the API (`.venv/bin/uvicorn backend.app.main:app --port 8000`) and the apps (`npm run dev` in `landing/`).

## Before you open a pull request
- [ ] `pytest -q tests` passes.
- [ ] `cd landing && npx tsc -b && npm run build` passes.
- [ ] UI changes follow [DESIGN.md](DESIGN.md): colour only as a role, B612 for figures, no glows, no em-dashes in copy.
- [ ] Transform changes keep the engine transport-agnostic (`handle(event) -> [(topic, key, event)]`) and update its
      `topology.json` and [docs/event-contracts.md](docs/event-contracts.md).
- [ ] A feature explainer in `docs/features/` for anything user-visible (problem → how → code → try it → limits).

## Commit style
Conventional prefixes (`feat:`, `fix:`, `docs:`, `test:`, `ops:`), present tense, the why in the body.

## Where to start
Open items live in [left.md](left.md) and [docs/next/FEATURE-PLAN.md](docs/next/FEATURE-PLAN.md).
