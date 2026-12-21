"""Output guards for RAG answers: grounding, citation hygiene and prompt-leak detection."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.guardrails.base import GuardResult

_CITE = re.compile(r"\[p\.\s*(\d+)\]")
_WORD = re.compile(r"[^\W_][\w\u0900-\u0dff]*")  # Indic vowel signs are not \w
_SENT = re.compile(r"(?<=[.!?])(?<!\[p\.)\s+")  # don't split inside "[p. 3]"
_STOP = frozenset(
    [
        "a",
        "an",
        "the",
        "and",
        "or",
        "of",
        "to",
        "in",
        "on",
        "for",
        "with",
        "is",
        "are",
        "was",
        "were",
        "be",
        "been",
        "it",
        "this",
        "that",
        "these",
        "those",
        "as",
        "at",
        "by",
        "from",
        "not",
        "no",
        "yes",
        "do",
        "does",
        "did",
        "has",
        "have",
        "had",
        "can",
        "could",
        "should",
        "would",
        "will",
        "may",
        "might",
        "must",
        "its",
        "their",
        "there",
    ]
)


@dataclass(frozen=True)
class Source:
    page_start: int
    page_end: int
    text: str


def _content_words(text: str) -> set[str]:
    return {w for w in _WORD.findall(text.lower()) if w not in _STOP and len(w) > 2}


def citation_guard(answer: str, sources: list[Source]) -> GuardResult:
    """Removes citations to pages that were not retrieved."""
    valid = {p for s in sources for p in range(s.page_start, s.page_end + 1)}
    bad = sorted({int(p) for p in _CITE.findall(answer) if int(p) not in valid})
    cleaned = _CITE.sub(lambda m: m.group(0) if int(m.group(1)) in valid else "", answer)
    return GuardResult.ok("citation", text=re.sub(r"[ \t]{2,}", " ", cleaned), removed=bad)


def grounding_guard(answer: str, sources: list[Source], min_overlap: float = 0.5) -> GuardResult:
    """Each sentence's content words must mostly appear in the retrieved sources.

    Unsupported sentences are dropped. If most of the answer is unsupported, block.
    """
    vocab: set[str] = set()
    for s in sources:
        vocab |= _content_words(s.text)
    kept, dropped = [], []
    scored = 0  # sentences with content words; filler like "Sure." doesn't count either way
    for sentence in filter(None, (x.strip() for x in _SENT.split(answer))):
        words = _content_words(_CITE.sub("", sentence))
        if not words:
            kept.append(sentence)
            continue
        scored += 1
        support = len(words & vocab) / len(words)
        (kept if support >= min_overlap else dropped).append(sentence)
    ratio = (scored - len(dropped)) / scored if scored else 0.0
    if ratio < 0.5:
        return GuardResult.block(
            "grounding", "Answer is not supported by the document", score=1 - ratio, dropped=dropped
        )
    return GuardResult.ok("grounding", text=" ".join(kept), dropped=dropped, supported_ratio=round(ratio, 3))


def leak_guard(answer: str, system_prompt: str, window: int = 60) -> GuardResult:
    """Blocks answers that reproduce a long verbatim slice of the system prompt."""
    norm_answer = " ".join(answer.split()).lower()
    norm_sys = " ".join(system_prompt.split()).lower()
    for i in range(0, max(1, len(norm_sys) - window), window // 2):
        if norm_sys[i : i + window] and norm_sys[i : i + window] in norm_answer:
            return GuardResult.block("leak", "Answer reveals internal instructions")
    return GuardResult.ok("leak")
