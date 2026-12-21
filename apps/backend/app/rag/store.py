"""Chunk stores. ``PgVectorStore`` is production (SQL below); ``MemoryStore`` is for tests and the
MCP server's ephemeral single-file sessions."""

from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass
from typing import Protocol

from app.rag.chunking import Chunk
from app.rag.words import terms


@dataclass
class Hit:
    chunk_id: int
    chunk: Chunk
    vector_sim: float = 0.0
    text_rank: float = 0.0


class ChunkStore(Protocol):
    def add(self, session_id: str, chunks: list[Chunk], embeddings: list[list[float]]) -> None: ...
    def vector_search(self, session_id: str, query_vec: list[float], k: int) -> list[Hit]: ...
    def text_search(self, session_id: str, query: str, k: int) -> list[Hit]: ...


def cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    na, nb = math.sqrt(sum(x * x for x in a)), math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


class MemoryStore:
    def __init__(self) -> None:
        self._rows: list[tuple[str, Chunk, list[float]]] = []

    def add(self, session_id: str, chunks: list[Chunk], embeddings: list[list[float]]) -> None:
        self._rows += [(session_id, c, e) for c, e in zip(chunks, embeddings, strict=True)]

    def vector_search(self, session_id: str, query_vec: list[float], k: int) -> list[Hit]:
        hits = [Hit(i, c, vector_sim=cosine(query_vec, e)) for i, (s, c, e) in enumerate(self._rows) if s == session_id]
        return sorted(hits, key=lambda h: h.vector_sim, reverse=True)[:k]

    def text_search(self, session_id: str, query: str, k: int) -> list[Hit]:
        """BM25: rare words count more than common ones, and long chunks have no advantage."""
        rows = [(i, c, Counter(terms(c.contextualized))) for i, (s, c, _) in enumerate(self._rows) if s == session_id]
        wanted = set(terms(query))
        if not rows or not wanted:
            return []
        average = sum(w.total() for _, _, w in rows) / len(rows) or 1
        rarity = {}
        for t in wanted:
            df = sum(t in w for _, _, w in rows)
            rarity[t] = math.log(1 + (len(rows) - df + 0.5) / (df + 0.5))
        hits = []
        for i, c, words in rows:
            norm = 1.2 * (0.25 + 0.75 * words.total() / average)
            score = sum(rarity[t] * words[t] * 2.2 / (words[t] + norm) for t in wanted if words[t])
            if score > 0:
                hits.append(Hit(i, c, text_rank=score))
        return sorted(hits, key=lambda h: h.text_rank, reverse=True)[:k]


# Production queries (PgVectorStore implementation lands with the DB layer, Phase 4).
VECTOR_SQL = """
SELECT id, content, page_start, page_end, heading_path, 1 - (embedding <=> :q) AS sim
FROM rag_chunk WHERE session_id = :sid AND expires_at > now()
ORDER BY embedding <=> :q LIMIT :k
"""
TEXT_SQL = """
SELECT id, content, page_start, page_end, heading_path, ts_rank_cd(tsv, plainto_tsquery('simple', :q)) AS rank
FROM rag_chunk WHERE session_id = :sid AND expires_at > now() AND tsv @@ plainto_tsquery('simple', :q)
ORDER BY rank DESC LIMIT :k
"""
