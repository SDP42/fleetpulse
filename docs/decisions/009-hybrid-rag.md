# ADR-009 · Hybrid RAG; cross-encoder reranker rejected

**Context.** Dispatchers paraphrase ("unloading spot full") while SOPs use policy terms ("bay occupied").

**Decision.** Section-level contextual chunks scored by TF-IDF and pre-trained `BAAI/bge-small-en-v1.5`
embeddings (fastembed/ONNX), fused with reciprocal-rank fusion; only documents sharing terms get a
lexical vote. Falls back to lexical if the model is unavailable.

**Tried and rejected.** `ms-marco-MiniLM-L-6-v2` cross-encoder reranking: on the failing paraphrase it
also preferred the wrong section, so it added latency without benefit.

**Consequences.** 7/7 paraphrased test questions retrieve the correct SOP first (`tests/test_rag.py`).
