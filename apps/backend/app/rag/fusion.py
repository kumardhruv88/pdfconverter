"""Hybrid retrieval helpers: Reciprocal Rank Fusion and a relevance gate."""

from __future__ import annotations

from collections.abc import Hashable, Sequence


def reciprocal_rank_fusion(rankings: Sequence[Sequence[Hashable]], k: int = 60) -> list[tuple[Hashable, float]]:
    """Fuse several ranked id lists (best first). score(d) = sum 1 / (k + rank)."""
    scores: dict[Hashable, float] = {}
    for ranking in rankings:
        for rank, doc_id in enumerate(ranking, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda kv: kv[1], reverse=True)


def passes_relevance_gate(best_vector_similarity: float | None, best_text_rank: float | None,
                          min_similarity: float = 0.35) -> bool:
    """If neither retriever found anything convincing, answer "not found" instead of guessing."""
    if best_text_rank and best_text_rank > 0:
        return True
    return best_vector_similarity is not None and best_vector_similarity >= min_similarity
