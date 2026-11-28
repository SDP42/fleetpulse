"""FleetPulse stream processor — runs as a Condense custom transform.

Logical stages (one deployed application, one connector):
  A ingest -> B validate/normalize -> C enrich -> D window/correlate -> E risk/constraints -> F route
"""

RULE_VERSION = "risk-rules-1.0"
SCHEMA_VERSION = "1.0"
