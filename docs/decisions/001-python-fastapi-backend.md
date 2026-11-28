# ADR-001 · Python + FastAPI for the backend

**Context.** The backend must consume stream outputs, persist projections, serve REST + WebSocket, and
host ML/AI. The solution spec proposed Python/FastAPI/SQLAlchemy/PostgreSQL.

**Decision.** Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2. SQLite (WAL) by default for zero-setup
demos; any SQLAlchemy URL (PostgreSQL) via `FP_DATABASE_URL`.

**Alternatives.** Node/NestJS (one language with the frontend, but weaker ML ecosystem); Go (fast, but
slower to iterate in 48 h).

**Consequences.** The same language runs the processor, backend, ML training and the copilot, so
features computed in the stream are reused verbatim by models. SQLite limits concurrent writers; fine for
a five-vehicle demo, switch to PostgreSQL for more.
