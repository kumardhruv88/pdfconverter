"""File inspection for the Smart Inbox and the agent's preconditions. Deterministic, no LLM."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any


TO_PDF = {"docx": "word-to-pdf", "pptx": "powerpoint-to-pdf", "xlsx": "excel-to-pdf", "image": "jpg-to-pdf"}


@dataclass
class FileFacts:
    type: str  # registry type id: pdf, docx, image…
    size_mb: float = 0.0
    pages: int = 0
    text_ratio: float = 1.0  # share of pages with a text layer
    encrypted: bool = False
    has_forms: bool = False
    suggestions: list[str] = field(default_factory=list)

    @property
    def scanned(self) -> bool:
        return self.type == "pdf" and self.pages > 0 and self.text_ratio < 0.2

    def to_dict(self) -> dict[str, Any]:
        return {**asdict(self), "scanned": self.scanned}


def suggest(facts: FileFacts) -> list[str]:
    """Ordered tool suggestions for the Smart Inbox."""
    if facts.type in TO_PDF:
        return [TO_PDF[facts.type]]
    if facts.type != "pdf":
        return []
    out: list[str] = []
    if facts.encrypted:
        out.append("unlock")
    if facts.scanned:
        out.append("ocr")
    if facts.size_mb > 20:
        out.append("compress")
    if facts.has_forms:
        out.append("forms")
    if facts.pages > 1:
        out += ["split", "organize"]
    out += ["chat", "summarize", "pdf-to-word", "sign"]
    seen: set[str] = set()
    return [t for t in out if not (t in seen or seen.add(t))][:6]


def inspect_pdf(path: Path) -> FileFacts:  # pragma: no cover - needs pikepdf
    """Reads structural facts with pikepdf. Text detection is a cheap heuristic (font resources)."""
    import pikepdf

    facts = FileFacts(type="pdf", size_mb=round(path.stat().st_size / 1_048_576, 2))
    try:
        pdf = pikepdf.open(path)
    except pikepdf.PasswordError:
        facts.encrypted = True
        facts.suggestions = suggest(facts)
        return facts
    with pdf:
        facts.pages = len(pdf.pages)
        with_text = sum(1 for p in pdf.pages if "/Font" in p.obj.get("/Resources", {}))
        facts.text_ratio = with_text / facts.pages if facts.pages else 1.0
        facts.has_forms = "/AcroForm" in pdf.Root
    facts.suggestions = suggest(facts)
    return facts
