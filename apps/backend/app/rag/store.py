"""Chunk stores. ``PgVectorStore`` is production (SQL below); ``MemoryStore`` is for tests and the
MCP server's ephemeral single-file sessions."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Protocol

from app.rag.chunking import Chunk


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


_WORD = re.compile(r"\w+")


class MemoryStore:
    def __init__(self) -> None:
        self._rows: list[tuple[str, Chunk, list[float]]] = []

    def add(self, session_id: str, chunks: list[Chunk], embeddings: list[list[float]]) -> None:
        self._rows += [(session_id, c, e) for c, e in zip(chunks, embeddings, strict=True)]

    def vector_search(self, session_id: str, query_vec: list[float], k: int) -> list[Hit]:
        hits = [Hit(i, c, vector_sim=cosine(query_vec, e)) for i, (s, c, e) in enumerate(self._rows) if s == session_id]
        return sorted(hits, key=lambda h: h.vector_sim, reverse=True)[:k]

    def text_search(self, session_id: str, query: str, k: int) -> list[Hit]:
        terms = {w.lower() for w in _WORD.findall(query) if len(w) > 2}
        hits = []
        for i, (s, c, _) in enumerate(self._rows):
            if s != session_id:
                continue
            words = [w.lower() for w in _WORD.findall(c.contextualized)]
            tf = sum(words.count(t) for t in terms) / (len(words) + 1)
            if tf > 0:
                hits.append(Hit(i, c, text_rank=tf))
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
