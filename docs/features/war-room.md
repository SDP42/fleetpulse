# Agent War Room

**Problem.** A hard recovery decision has several owners (dispatch, energy, yard, customer, insurer) who each see one
side of it.

**How it works.** `POST /api/warroom/{trip_id}` convenes five role agents over the live trip state. Each takes turns
citing evidence (risk factors, constraint checks, cascade cost, charger trust), votes, and the room ends in one
proposal. Every turn is published as `agent.turn` on `workflow.v1`. **Approve** goes through the normal action loop,
so stale state returns 409 and the outcome lands in the Impact Scorecard.

**Where.** `backend/app/routers/warroom.py`, `landing/src/apps/pages/WarRoom.tsx` (`/warroom`).

**Try it.** `/warroom` → pick a delivery → Approve. Test: `tests/test_warroom.py`.

**Limits.** The agents are deterministic role policies over the same evidence, not independent LLMs; a human approves.
