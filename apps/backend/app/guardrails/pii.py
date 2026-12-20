"""PII detection and masking.

Uses Microsoft Presidio when installed (``pip install .[ai]``); otherwise a regex
fallback with validation (Luhn for cards, mod-97 for IBAN) to keep false positives low.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.guardrails.base import GuardResult


@dataclass(frozen=True)
class Finding:
    type: str
    start: int
    end: int
    text: str


def _luhn(digits: str) -> bool:
    total, parity = 0, len(digits) % 2
    for i, ch in enumerate(digits):
        d = int(ch)
        if i % 2 == parity:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def _iban_ok(raw: str) -> bool:
    s = raw.replace(" ", "").upper()
    s = s[4:] + s[:4]
    num = "".join(str(int(c, 36)) for c in s)
    return int(num) % 97 == 1


_RULES: list[tuple[str, re.Pattern[str]]] = [
    ("EMAIL", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    ("CREDIT_CARD", re.compile(r"\b(?:\d[ -]?){13,19}\b")),
    ("IBAN", re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b")),
    ("IN_PAN", re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")),
    ("IN_AADHAAR", re.compile(r"\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b")),
    ("US_SSN", re.compile(r"\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b")),
    (
        "PHONE",
        re.compile(r"(?<![\w])(?:\+\d{1,3}[ -]?)?(?:\(\d{2,4}\)[ -]?)?\d{3,5}[ -]?\d{3,5}(?:[ -]?\d{2,4})?(?![\w])"),
    ),
    ("IP_ADDRESS", re.compile(r"\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b")),
]


def _regex_findings(text: str) -> list[Finding]:
    found: list[Finding] = []
    taken: list[tuple[int, int]] = []
    for kind, pattern in _RULES:
        for m in pattern.finditer(text):
            s, e = m.span()
            if any(s < te and e > ts for ts, te in taken):
                continue  # earlier, more specific rule already claimed this span
            value = m.group(0)
            digits = re.sub(r"\D", "", value)
            if kind == "CREDIT_CARD" and not (13 <= len(digits) <= 19 and _luhn(digits)):
                continue
            if kind == "IBAN" and not _iban_ok(value):
                continue
            if kind == "PHONE" and not (8 <= len(digits) <= 15):
                continue
            found.append(Finding(kind, s, e, value))
            taken.append((s, e))
    return sorted(found, key=lambda f: f.start)


def find_pii(text: str) -> list[Finding]:
    try:
        from presidio_analyzer import AnalyzerEngine  # type: ignore[import-not-found]
    except ImportError:
        return _regex_findings(text)
    results = AnalyzerEngine().analyze(text=text, language="en")  # pragma: no cover
    return [Finding(r.entity_type, r.start, r.end, text[r.start : r.end]) for r in results]  # pragma: no cover


def mask(text: str, findings: list[Finding] | None = None) -> str:
    findings = find_pii(text) if findings is None else findings
    out, last = [], 0
    for f in sorted(findings, key=lambda f: f.start):
        out.append(text[last : f.start])
        out.append(f"[{f.type}]")
        last = f.end
    out.append(text[last:])
    return "".join(out)


def pii_guard(block: bool = False):  # type: ignore[no-untyped-def]
    """Default: allow but return masked text. With block=True, refuse inputs containing PII."""

    def guard(text: str) -> GuardResult:
        findings = find_pii(text)
        if findings and block:
            return GuardResult.block("pii", "Input contains personal data", types=[f.type for f in findings])
        return GuardResult.ok("pii", masked=mask(text, findings), types=[f.type for f in findings])

    return guard
