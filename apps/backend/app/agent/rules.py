"""Deterministic intent rules: goal text -> workflow, with no LLM.

Runs before the LLM planner (ADR-0007). It covers the common goals instantly and makes
the agent work on machines with no model installed. Steps are emitted in a canonical
pipeline order, so "protect it and compress it" still compresses before encrypting.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from app.agent.inspect import TO_PDF, FileFacts
from app.workflow import Step, Workflow

_I = re.IGNORECASE


@dataclass(frozen=True)
class Intent:
    tool: str
    order: int  # canonical position in a pipeline
    pattern: re.Pattern[str]
    reason: str


INTENTS: list[Intent] = [
    Intent(
        "repair", 10, re.compile(r"\b(repair|fix|corrupt(ed)?|broken|damaged)\b", _I), "Recover the damaged file first"
    ),
    Intent("merge", 20, re.compile(r"\b(merge|combine|join|stitch|into one)\b", _I), "Combine the files in order"),
    Intent("rotate", 30, re.compile(r"\b(rotate|turn|upside[- ]down|sideways)\b", _I), "Fix the page orientation"),
    Intent("crop", 32, re.compile(r"\b(crop|trim (the )?margins?)\b", _I), "Trim the margins"),
    Intent(
        "split", 35, re.compile(r"\b(split|separate|break (it )?(up|apart)|extract pages?)\b", _I), "Split the document"
    ),
    Intent(
        "ocr",
        40,
        re.compile(r"\b(ocr|searchable|recogni[sz]e text|selectable text|scanned)\b", _I),
        "Make the text searchable",
    ),
    Intent(
        "redact",
        50,
        re.compile(r"\b(redact|black ?out|remove (the )?(sensitive|personal|confidential))\b", _I),
        "Remove sensitive content permanently",
    ),
    Intent("translate", 55, re.compile(r"\btranslat(e|ion)\b", _I), "Translate while keeping the layout"),
    Intent("watermark", 60, re.compile(r"\b(watermark|stamp)\b", _I), "Stamp a watermark"),
    Intent(
        "page-numbers", 65, re.compile(r"\b(page numbers?|number (the )?pages|paginat\w*)\b", _I), "Add page numbers"
    ),
    Intent(
        "compress",
        70,
        re.compile(
            r"\b(compress|smaller|shrink|reduce (the )?(file )?size|too (big|large)|under \d+ ?mb|for email)\b", _I
        ),
        "Reduce the file size",
    ),
    Intent("pdf-to-pdfa", 75, re.compile(r"\b(pdf/?a|archiv\w*|long[- ]term)\b", _I), "Convert to archival PDF/A"),
    Intent(
        "protect",
        80,
        re.compile(r"\b(protect|encrypt|password[- ]protect|lock (it|the file|the pdf)|add (a )?password)\b", _I),
        "Encrypt with a password you choose",
    ),
    Intent(
        "pdf-to-word",
        90,
        re.compile(r"\b(to|into|as) (an? )?(editable )?(word|docx?)\b|\bpdf to word\b", _I),
        "Convert to an editable Word document",
    ),
    Intent(
        "pdf-to-excel",
        90,
        re.compile(r"\b(to|into|as) (an? )?(excel|xlsx|spreadsheet)\b|\bextract (the )?tables?\b", _I),
        "Extract tables to Excel",
    ),
    Intent(
        "pdf-to-powerpoint",
        90,
        re.compile(r"\b(to|into|as) (an? )?(powerpoint|pptx?|slides)\b", _I),
        "Convert to slides",
    ),
    Intent("pdf-to-markdown", 90, re.compile(r"\b(to|into|as) markdown\b|\bpdf to md\b", _I), "Convert to Markdown"),
    Intent("pdf-to-jpg", 90, re.compile(r"\b(to|into|as) (jpe?g|png|images?)\b", _I), "Export pages as images"),
    Intent(
        "summarize",
        95,
        re.compile(r"\b(summari[sz]e|summary|tl;?dr|key points)\b", _I),
        "Summarize with page citations",
    ),
]

REFUSALS = re.compile(
    r"\b(crack|brute[- ]?force|guess the password|bypass (the )?(password|encryption|drm)"
    r"|remove (the )?password without)\b",
    _I,
)

LANGS = {
    "english": "en",
    "hindi": "hi",
    "spanish": "es",
    "french": "fr",
    "german": "de",
    "portuguese": "pt",
    "italian": "it",
    "japanese": "ja",
    "chinese": "zh",
    "arabic": "ar",
    "russian": "ru",
    "bengali": "bn",
    "tamil": "ta",
    "telugu": "te",
    "marathi": "mr",
    "urdu": "ur",
    "korean": "ko",
    "dutch": "nl",
}

_CLAUSE_SPLIT = re.compile(r",|;|\band then\b|\bthen\b|\band\b|\balso\b|\bafter that\b", _I)
_FILLER = re.compile(
    r"^\s*(please|pls|can you|could you|i want to|i need to|i'd like to|help me|just"
    r"|it|them|this|these|the file|the pdf|my|for me|[.!?])*\s*$",
    _I,
)
# ops that need a text layer: if the input is scanned, OCR is inserted before them
NEEDS_TEXT = {"pdf-to-word", "pdf-to-excel", "pdf-to-powerpoint", "pdf-to-markdown", "translate", "summarize", "redact"}


@dataclass
class RulePlan:
    workflow: Workflow | None
    confidence: float
    refusal: str | None = None
    unmatched: list[str] = field(default_factory=list)


def _options(tool: str, goal: str) -> dict[str, Any]:
    g = goal.lower()
    if tool == "compress":
        if re.search(r"\b(extreme|maximum|max|as small as possible|smallest)\b", g):
            return {"level": "extreme"}
        if re.search(r"\b(high quality|best quality|print)\b", g):
            return {"level": "low"}
        return {"level": "recommended"}
    if tool == "rotate":
        m = re.search(r"\b(90|180|270)\b", g)
        if m:
            return {"angle": int(m.group(1))}
        return {"angle": 180} if "upside" in g else {"angle": 90}
    if tool == "translate":
        for name, code in LANGS.items():
            if re.search(rf"\b(to|into) {name}\b", g):
                return {"target": code}
        return {"target": "$prompt"}
    if tool == "watermark":
        m = re.search(r"[\"“']([^\"”']{1,60})[\"”']", goal)
        word = re.search(r"\b(confidential|draft|copy|sample|internal)\b", g)
        return {"text": m.group(1) if m else (word.group(1).upper() if word else "CONFIDENTIAL")}
    if tool == "protect":
        return {"password": "$prompt"}
    if tool == "summarize" and re.search(r"\b(short|brief|quick)\b", g):
        return {"length": "short"}
    return {}


def plan_with_rules(goal: str, files: list[FileFacts]) -> RulePlan:
    if REFUSALS.search(goal):
        return RulePlan(
            None,
            1.0,
            refusal="Quire can only unlock files when you know the password. It never cracks or bypasses protection.",
        )

    matched: dict[str, Intent] = {}
    unmatched: list[str] = []
    for clause in _CLAUSE_SPLIT.split(goal):
        if not clause or _FILLER.match(clause):
            continue
        hits = [i for i in INTENTS if i.pattern.search(clause)]
        if not hits:
            unmatched.append(clause.strip())
        for i in hits:
            matched.setdefault(i.tool, i)

    # conversions to non-PDF formats are terminal; keep at most one
    terminal = [i for i in matched.values() if i.order == 90]
    if len(terminal) > 1:
        return RulePlan(None, 0.3, unmatched=unmatched)
    if not matched:
        return RulePlan(None, 0.0, unmatched=unmatched)

    intents = sorted(matched.values(), key=lambda i: i.order)
    steps = [Step(i.tool, _options(i.tool, goal), i.reason) for i in intents]
    steps = add_preconditions(steps, files)
    # Several files without "merge" = batch mode: the workflow runs once per file.
    confidence = 1.0 if not unmatched else max(0.2, 1 - 0.35 * len(unmatched))
    return RulePlan(Workflow(name=_name(intents), steps=steps), confidence, unmatched=unmatched)


def add_preconditions(steps: list[Step], files: list[FileFacts]) -> list[Step]:
    """Rule-inserted steps the user didn't ask for but the plan needs."""
    tools = [s.tool for s in steps]
    pre: list[Step] = []
    types = {f.type for f in files}
    if types and types <= set(TO_PDF) and len(types) == 1:
        t = next(iter(types))
        if not tools or tools[0] != TO_PDF[t]:
            pre.append(Step(TO_PDF[t], {}, "Convert to PDF first"))
    if any(f.encrypted for f in files) and "unlock" not in tools:
        pre.append(Step("unlock", {"password": "$prompt"}, "The file is password-protected"))
    if any(f.scanned for f in files) and "ocr" not in tools and NEEDS_TEXT & set(tools):
        idx = next(i for i, s in enumerate(steps) if s.tool in NEEDS_TEXT)
        steps = [*steps[:idx], Step("ocr", {}, "The file is scanned, so recognize its text first"), *steps[idx:]]
    return pre + steps


def _name(intents: list[Intent]) -> str:
    names = [i.tool.replace("-", " ") for i in intents]
    return (", ".join(names[:-1]) + " & " + names[-1] if len(names) > 1 else names[0]).capitalize()
