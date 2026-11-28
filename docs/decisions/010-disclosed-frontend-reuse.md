# ADR-010 · Reuse the pre-window frontend, with disclosure

**Context.** A static UI prototype existed before the window. Rules §8 allow prebuilt frontend if
disclosed; hiding it or faking history is grounds for disqualification (§16).

**Decision.** Copy the files (not the git history) into `frontend/`, disclose in `frontend/REUSE.md` and
the README, and build all live behavior in `frontend/live/` during the window.

**Consequences.** Clear provenance; everything that makes the UI live is visibly new work.
