"""Automation policy: which reactions run on their own and which wait for a human.

Tiers (decided by consequence, not convenience):
  autonomous      — internal, reversible, no external party, no money/legal effect. Runs immediately.
  auto_with_undo  — reversible and low-impact but leaves the building (customer, partner soft-hold).
                    Runs after an undo window unless a human cancels.
  human_required  — changes who does the work, files with an authority, or claims money. Queued for approval.
  prohibited      — never automated (vehicle control, speed instructions, safety settings).

Runtime escalation: a rule's tier is raised when the evidence is weak (provisional/stale inputs, low
confidence) or the stakes are high (urgent band, critical flag). Escalation never lowers a tier.
"""
from __future__ import annotations

from dataclasses import dataclass, field

TIER_ORDER = ["autonomous", "auto_with_undo", "human_required", "prohibited"]


@dataclass(frozen=True)
class Rule:
    key: str
    title: str
    tier: str
    party: str
    why_tier: str
    reversible: bool
    external: bool
    money_or_legal: bool
    undo_seconds: int = 0
    escalate_on: tuple[str, ...] = field(default_factory=tuple)


RULES: dict[str, Rule] = {r.key: r for r in [
    Rule("quarantine_bad_events", "Quarantine malformed events", "autonomous", "Data platform",
         "Internal data hygiene; rejected events stay inspectable.", True, False, False),
    Rule("flag_stale_feed", "Mark stale feed as unknown", "autonomous", "Dispatcher",
         "Honesty about evidence age; no action taken on the world.", True, False, False),
    Rule("evidence_snapshot", "Seal SLA evidence pack at case open", "autonomous", "Shipper ↔ carrier",
         "Read-only record; sealing early prevents later tampering.", True, False, False),
    Rule("health_quarantine_pool", "Exclude flagged vehicle from backup pool", "autonomous", "Fleet maintenance",
         "Conservative and reversible; only removes a vehicle from suggestions.", True, False, False),
    Rule("dealer_slot_draft", "Draft dealer service slot", "autonomous", "OEM / dealer",
         "A draft only; booking itself needs approval.", True, False, False),
    Rule("city_hazard_broadcast", "Share anonymised waterlogging alert", "autonomous", "City control room",
         "Aggregated counts, no identifiers; public-safety value is time-critical.", True, True, False,
         escalate_on=("low_confidence",)),
    Rule("customer_eta_notice", "Proactive late-delivery message", "auto_with_undo", "End customer",
         "Reaches a customer, so a short undo window; wrong ETAs erode trust.", True, True, False, undo_seconds=60,
         escalate_on=("provisional", "urgent", "large_delay")),
    Rule("bay_soft_hold", "Soft-hold alternative loading bay", "auto_with_undo", "Consignee site",
         "Short-lived hold that expires on its own; frees a better interval.", True, True, False, undo_seconds=45,
         escalate_on=("provisional",)),
    Rule("charger_soft_hold", "Soft-hold charger slot (OCPI ReserveNow)", "auto_with_undo", "Charge-point operator",
         "Expiring reservation, cancellable; avoids an energy-reserve breach.", True, True, False, undo_seconds=45,
         escalate_on=("provisional", "critical")),
    Rule("reassign_vehicle", "Reassign delivery to backup vehicle", "human_required", "Dispatcher / driver",
         "Changes who does the work and where vehicles go.", False, False, False),
    Rule("ewaybill_partB", "File e-way bill Part-B vehicle update", "human_required", "GST authority",
         "Statutory filing with legal effect.", False, True, True),
    Rule("insurer_fnol", "Submit first notice of loss", "human_required", "Insurer",
         "Starts a claim with financial consequences.", False, True, True),
    Rule("penalty_claim", "Raise SLA penalty / dispute", "human_required", "Shipper ↔ carrier",
         "Money between companies.", False, True, True),
    Rule("remove_from_service", "Take vehicle out of service", "human_required", "Fleet maintenance",
         "Affects capacity and the driver's shift.", True, False, False),
    Rule("vehicle_control", "Any command to a vehicle (speed, route, immobiliser)", "prohibited", "—",
         "Out of scope by design: FleetPulse never controls vehicles or safety settings.", False, True, True),
]}


def effective_tier(rule: Rule, signals: set[str]) -> tuple[str, list[str]]:
    """Raise the tier when any of the rule's escalation signals is present."""
    hits = [s for s in rule.escalate_on if s in signals]
    if not hits or rule.tier in ("human_required", "prohibited"):
        return rule.tier, []
    return "human_required", hits


def catalogue() -> list[dict]:
    return [{"key": r.key, "title": r.title, "tier": r.tier, "party": r.party, "why_tier": r.why_tier,
             "reversible": r.reversible, "external": r.external, "money_or_legal": r.money_or_legal,
             "undo_seconds": r.undo_seconds, "escalates_to_human_on": list(r.escalate_on)}
            for r in sorted(RULES.values(), key=lambda r: TIER_ORDER.index(r.tier))]
