# SLA dispute evidence pack

**Problem.** Shippers and carriers argue about late-delivery penalties with calls and screenshots.

**How** (`backend/app/features/evidence.py`). Delay minutes are split into causes and parties —
road congestion (external), occupied consignee bay (consignee site), energy/health (carrier), handoff
(mitigation) — each citing the first, middle and last supporting events. A penalty recommendation follows
the playbook (`docs/playbook/01-sla-and-penalties.md`). The pack is sealed with SHA-256 over canonical JSON;
automation seals one at the moment a case opens so later edits are detectable.

**S1 example.** 9.8 min road + 12 min consignee bay → carrier-attributable share 0 %.

**Limit.** Attribution rules are a demo policy, not a contract.
