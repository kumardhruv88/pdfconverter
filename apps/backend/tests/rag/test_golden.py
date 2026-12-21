"""Scores the document chat on a fixed set of questions. The web app's search is scored on the same file."""

import json
from pathlib import Path

import pytest

from app.config import get_settings
from app.llm import OllamaClient
from app.rag import MemoryStore, answer
from app.rag.answer import retrieve
from app.rag.chunking import chunk_pages

GOLDEN = json.loads((Path(__file__).parent / "golden.json").read_text("utf-8"))
QUESTIONS = GOLDEN["answerable"]


def test_keyword_search_finds_the_page() -> None:
    chunks = chunk_pages(GOLDEN["pages"])
    store = MemoryStore()
    store.add("g", chunks, [[0.0]] * len(chunks))
    missed = {1: [], 3: []}
    for q in QUESTIONS:
        pages = [h.chunk.page_start for h in store.text_search("g", q["question"], 3)]
        for k, out in missed.items():
            if not set(pages[:k]) & set(q["pages"]):
                out.append((q["question"], pages))
    assert len(missed[3]) <= len(QUESTIONS) * 0.1, missed[3]
    assert len(missed[1]) <= len(QUESTIONS) * 0.3, missed[1]


@pytest.mark.eval
def test_answers_of_a_real_model() -> None:
    """pytest -m eval, with QUIRE_LLM_MODEL set and Ollama running. Targets: docs/12-agentic-ai.md."""
    s = get_settings()
    if not s.llm_enabled:
        pytest.skip("QUIRE_LLM_MODEL is not set")
    llm = OllamaClient(s.llm_base_url, s.llm_model, s.embed_model)
    chunks = chunk_pages(GOLDEN["pages"])
    store = MemoryStore()
    store.add("g", chunks, llm.embed([c.contextualized for c in chunks]))

    found = correct = cited = cited_right = 0
    for q in QUESTIONS:
        found += bool({h.chunk.page_start for h in retrieve(store, llm, "g", q["question"])} & set(q["pages"]))
        a = answer(store, llm, "g", q["question"])
        correct += not a.refused and all(f.lower() in a.text.lower() for f in q["facts"])
        cited += len(a.citations)
        cited_right += len(set(a.citations) & set(q["pages"]))
    refused = sum(answer(store, llm, "g", q).refused for q in GOLDEN["unanswerable"])

    scores = {
        "hit@6": found / len(QUESTIONS),
        "correct": correct / len(QUESTIONS),
        "citation precision": cited_right / max(1, cited),
        "refusals": refused / len(GOLDEN["unanswerable"]),
    }
    print(s.llm_model, scores)
    assert scores["hit@6"] >= 0.9 and scores["citation precision"] >= 0.85, scores
    assert scores["correct"] >= 0.8 and scores["refusals"] >= 0.8, scores
