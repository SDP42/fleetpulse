#!/usr/bin/env python3
"""Pre-deploy check for the Condense pipeline (rulebook §07, §16).

Reads condense/connectors.json and every custom connector's folder, then fails if:
  - more than 10 connectors would be deployed (deployed + ready + planned; `optional` counted separately),
  - a connector uses a topic outside the 9 created ones (plus the one reserved topic),
  - a custom connector folder is missing Dockerfile / main.py / topology.json / the vendored confluent_kafka wheel,
  - a Dockerfile would reach PyPI (Condense build servers cannot),
  - a consumer group does not carry the team prefix,
  - topology.json disagrees with its own prefixed `condense_topics`.

usage: python3 scripts/condense_check.py [--plan]
  --plan  also prints the deploy order with the variable names to declare in each draft (never values).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE_ENV = ["KAFKA_BOOTSTRAP_SERVERS", "KAFKA_SECURITY_PROTOCOL", "KAFKA_SASL_MECHANISM", "KAFKA_USERNAME",
            "KAFKA_PASSWORD (type Password, no default)", "TOPIC_PREFIX", "FP_RUNTIME"]
COUNTED = ("deployed", "ready", "planned", "retire")  # retire = still on the canvas, still counts


def load() -> dict:
    return json.loads((ROOT / "condense" / "connectors.json").read_text(encoding="utf-8"))


def topology(c: dict) -> dict:
    if not c.get("dir"):
        return {"inputs": c.get("inputs", []), "outputs": c.get("outputs", [])}
    return json.loads((ROOT / "condense" / c["dir"] / "topology.json").read_text(encoding="utf-8"))


def check(m: dict) -> list[str]:
    errs: list[str] = []
    cons, caps, prefix = m["connectors"], m["caps"], m["topic_prefix"]
    allowed = set(m["topics"]) | {m["reserved_topic"]}
    names = [c["name"] for c in cons]
    if len(names) != len(set(names)):
        errs.append("duplicate connector names")
    counted = [c for c in cons if c["status"] in COUNTED]
    if len(counted) > caps["connectors"]:
        errs.append(f"{len(counted)} connectors planned, cap is {caps['connectors']}")
    if sum(c["status"] != "retire" for c in cons) > caps["connectors"]:
        errs.append(f"connectors incl. optional exceed the cap of {caps['connectors']}")
    if len(m["topics"]) + 1 > caps["topics"]:
        errs.append("topic list plus reserved topic exceeds the topic cap")
    for c in cons:
        n = c["name"]
        if c["status"] not in COUNTED + ("optional",):
            errs.append(f"{n}: unknown status {c['status']!r}")
        if c.get("dir"):
            d = ROOT / "condense" / c["dir"]
            for f in ("Dockerfile", "main.py", "topology.json", "requirements.txt"):
                if not (d / f).is_file():
                    errs.append(f"{n}: missing {f}")
            if not list((d / "vendor").glob("confluent_kafka-*.whl")):
                errs.append(f"{n}: vendor/confluent_kafka wheel missing (PyPI is unreachable from Condense)")
            df = (d / "Dockerfile").read_text(encoding="utf-8") if (d / "Dockerfile").is_file() else ""
            if "pip install" in df and "--no-index" not in df:
                errs.append(f"{n}: Dockerfile pip install without --no-index would hit PyPI")
        try:
            t = topology(c)
        except (OSError, ValueError) as e:
            errs.append(f"{n}: topology.json unreadable ({type(e).__name__})")
            continue
        for topic in t.get("inputs", []) + t.get("outputs", []):
            if topic not in allowed:
                errs.append(f"{n}: topic {topic!r} is not one of the created topics")
            elif topic == m["reserved_topic"] and c["status"] != "optional":
                errs.append(f"{n}: only the optional urgent-filter may use the reserved topic")
        g = t.get("consumer_group")
        if g and not g.startswith(prefix):
            errs.append(f"{n}: consumer group {g!r} lacks prefix {prefix!r}")
        ct = t.get("condense_topics")
        if ct:
            for side, key in (("input", "inputs"), ("output", "outputs")):
                want = [prefix + x for x in t.get(key, [])]
                if ct.get(side, []) != want:
                    errs.append(f"{n}: condense_topics.{side} {ct.get(side)} != {want}")
    return errs


def plan(m: dict) -> str:
    rows = []
    for c in sorted(m["connectors"], key=lambda c: c["order"]):
        t = topology(c)
        io = f"{','.join(t.get('inputs', [])) or '-'} -> {','.join(t.get('outputs', [])) or '-'}"
        line = f"{c['order']:>2}. {c['name']:<22} {c['status']:<9} {c['kind']:<17} {io}"
        if c["status"] == "retire":
            line += f"\n      DELETE in Condense: {c.get('note', '')}"
        elif c["status"] != "deployed" and c.get("dir"):
            env = BASE_ENV + [f"{k}={v}" for k, v in c.get("extra_env", {}).items()]
            line += f"\n      sync: condense-sync.sh {c['dir']}   publish {c.get('next_version')} as Transform\n      env:  " + ", ".join(env)
        elif c["status"] == "deployed" and c.get("next_version"):
            line += f"\n      redeploy {c['next_version']} (Update Existing, then node Edit -> version): {c.get('redeploy_for')}"
        rows.append(line)
    return "\n".join(rows)


def main(argv: list[str]) -> int:
    m = load()
    errs = check(m)
    counted = sum(c["status"] in COUNTED for c in m["connectors"])
    deployed = sum(c["status"] == "deployed" for c in m["connectors"])
    print(f"connectors: {deployed} deployed, {counted} planned in total, cap {m['caps']['connectors']}; "
          f"topics: {len(m['topics'])} created + 1 reserved, cap {m['caps']['topics']}")
    if "--plan" in argv:
        print(plan(m))
    for e in errs:
        print("FAIL", e)
    print("OK" if not errs else f"{len(errs)} problem(s)")
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
