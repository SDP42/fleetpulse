"""Hybrid retrieval over the dispatcher playbook (docs/playbook/*.md).

Section-level chunks scored two ways and fused with reciprocal-rank fusion (RRF):
  * lexical  — TF-IDF with bigrams (exact policy terms such as "Part-B", "10%")
  * semantic — pre-trained BAAI/bge-small-en-v1.5 sentence embeddings (MIT) via fastembed/ONNX
If the embedding model is unavailable (offline first run), retrieval degrades to lexical only.
Each hit carries its source for citation.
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
    title: str = ""

    @property
    def indexed(self) -> str:
        """Contextual chunk: document title + section heading + body."""
        return f"{self.title} — {self.heading}. {self.text}"


def _chunks() -> list[Chunk]:
    out: list[Chunk] = []
    for path in sorted(PLAYBOOK.glob("*.md")):
        title, heading, buf = path.stem, "", []
        for line in path.read_text().splitlines():
            if line.startswith("#"):
                if buf:
                    out.append(Chunk(path.name, heading or title, " ".join(buf).strip(), title))
                    buf = []
                heading = line.lstrip("# ").strip()
                if line.startswith("# "):
                    title = heading
            elif line.strip():
                buf.append(line.strip("- ").strip())
        if buf:
            out.append(Chunk(path.name, heading or title, " ".join(buf).strip(), title))
    return out


@lru_cache(maxsize=1)
def _index():
    chunks = _chunks()
    vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english", sublinear_tf=True)
    matrix = vec.fit_transform([c.indexed for c in chunks])
    return chunks, vec, matrix


EMBED_MODEL = "BAAI/bge-small-en-v1.5"


@lru_cache(maxsize=1)
def _embeddings():
    try:
        import numpy as np
        from fastembed import TextEmbedding
        model = TextEmbedding(EMBED_MODEL)
        chunks, _, _ = _index()
        docs = np.array(list(model.embed([c.indexed for c in chunks])))
        return model, docs / np.linalg.norm(docs, axis=1, keepdims=True)
    except Exception:  # model download blocked / package missing → lexical only
        return None


def search(query: str, k: int = 3) -> list[dict]:
    chunks, vec, matrix = _index()
    q = re.sub(r"[^\w\s%°.-]", " ", query)
    lex = cosine_similarity(vec.transform([q]), matrix)[0]
    # only documents that actually share terms get a lexical vote
    ranks = {i: (1 / (60 + r) if lex[i] > 0 else 0.0) for r, i in enumerate(lex.argsort()[::-1])}
    sem = None
    emb = _embeddings()
    if emb:
        import numpy as np
        model, docs = emb
        qv = np.array(list(model.query_embed([query])))[0]
        sem = docs @ (qv / np.linalg.norm(qv))
        for r, i in enumerate(sem.argsort()[::-1]):
            ranks[i] += 1 / (60 + r)
    order = sorted(ranks, key=ranks.get, reverse=True)[:k]
    return [{"source": chunks[i].source, "section": chunks[i].heading, "text": chunks[i].text,
             "lexical": round(float(lex[i]), 3), "semantic": None if sem is None else round(float(sem[i]), 3),
             "retrieval": "hybrid-rrf" if sem is not None else "lexical"} for i in order
            if lex[i] > 0.02 or (sem is not None and sem[i] > 0.55)]
