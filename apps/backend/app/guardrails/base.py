"""Guard primitives. Every guard returns a GuardResult; chains stop at the first block."""

from __future__ import annotations

import threading
from collections import Counter
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from typing import Any

_decisions: Counter[tuple[str, str]] = Counter()
_lock = threading.Lock()


def decisions() -> dict[tuple[str, str], int]:
    """How often each guard allowed or blocked since the process started. Counts only, no content."""
    with _lock:
        return dict(_decisions)


@dataclass
class GuardResult:
    guard: str
    allowed: bool
    reason: str = ""
    score: float = 0.0
    data: dict[str, Any] = field(default_factory=dict)  # e.g. masked text, findings

    def __post_init__(self) -> None:
        with _lock:
            _decisions[(self.guard, "allow" if self.allowed else "block")] += 1

    @classmethod
    def ok(cls, guard: str, **data: Any) -> GuardResult:
        return cls(guard=guard, allowed=True, data=data)

    @classmethod
    def block(cls, guard: str, reason: str, score: float = 1.0, **data: Any) -> GuardResult:
        return cls(guard=guard, allowed=False, reason=reason, score=score, data=data)


Guard = Callable[[str], GuardResult]


def run_chain(text: str, guards: Iterable[Guard]) -> list[GuardResult]:
    """Runs guards in order; stops after the first blocking result. Returns all results."""
    results: list[GuardResult] = []
    for guard in guards:
        r = guard(text)
        results.append(r)
        if not r.allowed:
            break
    return results


def first_block(results: list[GuardResult]) -> GuardResult | None:
    return next((r for r in results if not r.allowed), None)


def length_guard(max_chars: int = 4000) -> Guard:
    def guard(text: str) -> GuardResult:
        if len(text) > max_chars:
            return GuardResult.block("length", f"Input longer than {max_chars} characters")
        return GuardResult.ok("length")

    return guard
