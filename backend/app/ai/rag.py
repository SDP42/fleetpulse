"""Retrieval over the dispatcher playbook (docs/playbook/*.md).

Section-level chunks, TF-IDF with bigrams and cosine similarity — fully local and deterministic, so the
copilot's retrieval works offline. Each hit carries its source for citation.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from .. import ROOT

PLAYBOOK = ROOT / "docs" / "playbook"


@dataclass
class Chunk:
    source: str
    heading: str
    text: str


def _chunks() -> list[Chunk]:
    out: list[Chunk] = []
    for path in sorted(PLAYBOOK.glob("*.md")):
        title, heading, buf = path.stem, "", []
        for line in path.read_text().splitlines():
            if line.startswith("#"):
                if buf:
                    out.append(Chunk(path.name, heading or title, " ".join(buf).strip()))
                    buf = []
                heading = line.lstrip("# ").strip()
                if line.startswith("# "):
                    title = heading
            elif line.strip():
                buf.append(line.strip("- ").strip())
        if buf:
            out.append(Chunk(path.name, heading or title, " ".join(buf).strip()))
    return out


@lru_cache(maxsize=1)
def _index():
    chunks = _chunks()
    vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english", sublinear_tf=True)
    matrix = vec.fit_transform([f"{c.heading}. {c.text}" for c in chunks])
    return chunks, vec, matrix


def search(query: str, k: int = 3) -> list[dict]:
    chunks, vec, matrix = _index()
    q = re.sub(r"[^\w\s%°.-]", " ", query)
    sims = cosine_similarity(vec.transform([q]), matrix)[0]
    order = sims.argsort()[::-1][:k]
    return [{"source": chunks[i].source, "section": chunks[i].heading, "text": chunks[i].text,
             "score": round(float(sims[i]), 3)} for i in order if sims[i] > 0.02]
