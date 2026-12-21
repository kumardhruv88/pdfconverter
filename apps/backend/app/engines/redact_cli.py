"""Standalone script: `python -I redact_cli.py job.json`. Uses PyMuPDF (AGPL-3.0), so it only runs as
its own process (ADR-0002).

True redaction: text, image pixels and drawings under a mark are deleted, not covered. The saved
file is opened again and searched; if anything is left, we fail instead of returning it.
"""

from __future__ import annotations

import json
import re
import sys
from typing import Any

NOTHING_FOUND, LEFTOVER, BAD_REGEX = 21, 22, 23  # exit codes, see redact.py


def line_chars(page: Any) -> list[tuple[str, list[Any]]]:
    out = []
    for block in page.get_text("rawdict")["blocks"]:
        for line in block.get("lines", []):
            chars = [c for span in line["spans"] for c in span["chars"]]
            out.append(("".join(c["c"] for c in chars), [c["bbox"] for c in chars]))
    return out


def find(page: Any, terms: list[str], patterns: list[re.Pattern[str]]) -> list[Any]:
    import fitz

    rects = [r for term in terms for r in page.search_for(term)]  # case-insensitive, follows line wraps
    if patterns:
        for text, boxes in line_chars(page):
            for pattern in patterns:
                for m in pattern.finditer(text):
                    if m.end() > m.start():
                        rect = fitz.Rect(boxes[m.start()])
                        for b in boxes[m.start() : m.end()]:
                            rect |= fitz.Rect(b)
                        rects.append(rect)
    return rects


def mentions(text: str, terms: list[str], patterns: list[re.Pattern[str]]) -> bool:
    low = text.lower()
    return any(t.lower() in low for t in terms) or any(p.search(text) for p in patterns)


def drop_active_content(doc: Any) -> None:
    """scrub() misses scripts that run on opening and attachments in the name tree. Unlink them, and
    saving with garbage collection then deletes the objects themselves."""
    catalog = doc.pdf_catalog()
    names = catalog, "Names/"
    kind, value = doc.xref_get_key(catalog, "Names")
    if kind == "xref":
        names = int(value.split()[0]), ""
    for xref, key in [
        (catalog, "OpenAction"),
        (catalog, "AA"),
        (catalog, "AF"),
        *([] if kind == "null" else [(names[0], names[1] + k) for k in ("JavaScript", "EmbeddedFiles")]),
        *((page.xref, "AA") for page in doc),
    ]:
        if doc.xref_get_key(xref, key)[0] != "null":
            doc.xref_set_key(xref, key, "null")


def main(job: dict[str, Any]) -> int:
    import fitz

    terms = [t.strip() for t in job["terms"] if t.strip()]
    try:
        patterns = [re.compile(p) for p in job["regex"] if p]
    except re.error:
        return BAD_REGEX
    doc = fitz.open(job["src"])
    marked = 0
    for page in doc:
        # boxes come from the page as displayed; annotations use unrotated coordinates
        shown = page.rect
        rects = find(page, terms, patterns)
        drawn = []
        for b in job["boxes"]:
            if b["page"] == page.number + 1:
                r = fitz.Rect(
                    b["x"] * shown.width,
                    b["y"] * shown.height,
                    (b["x"] + b["w"]) * shown.width,
                    (b["y"] + b["h"]) * shown.height,
                )
                drawn.append((r * page.derotation_matrix).normalize())
        # form fields and comments keep their text outside the page content
        for item in [*(page.widgets() or []), *(page.annots() or [])]:
            info = getattr(item, "info", None) or {}
            texts = [
                str(getattr(item, "field_value", "") or ""),
                str(info.get("content", "")),
                str(info.get("title", "")),
            ]
            hit = any(mentions(t, terms, patterns) for t in texts)
            if hit or any(item.rect.intersects(r) for r in rects + drawn):
                rects.append(fitz.Rect(item.rect))
                (page.delete_widget if hasattr(item, "field_value") else page.delete_annot)(item)
        # a word found by search only takes drawings inside it (keeps table borders); a box drawn by
        # the user takes every drawing it touches, so no half-hidden signature stays recoverable
        for group, graphics in (
            (rects, fitz.PDF_REDACT_LINE_ART_REMOVE_IF_COVERED),
            (drawn, fitz.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED),
        ):
            for r in group:
                page.add_redact_annot(r, fill=(0, 0, 0))
            if group:
                marked += len(group)
                page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_PIXELS, graphics=graphics)
    toc = doc.get_toc(simple=True)
    clean_toc = [[lvl, "[redacted]" if mentions(t, terms, patterns) else t, p] for lvl, t, p in toc]
    if clean_toc != toc:
        marked += 1
        doc.set_toc(clean_toc)
    if not marked:
        return NOTHING_FOUND
    strip = bool(job["strip"])
    doc.scrub(
        thumbnails=True,  # always: a thumbnail is a picture of the page before redaction
        attached_files=strip,
        embedded_files=strip,
        javascript=strip,
        metadata=strip,
        xml_metadata=strip,
        clean_pages=False,
        hidden_text=False,  # the OCR layer of a scan: only the redacted words may go
        redactions=False,
        remove_links=False,
        reset_fields=False,
        reset_responses=False,
    )
    if strip:
        drop_active_content(doc)
    else:
        meta = {k: "" if mentions(v or "", terms, patterns) else v for k, v in doc.metadata.items()}
        doc.set_metadata({k: v for k, v in meta.items() if k not in ("format", "encryption")})
        if mentions(doc.get_xml_metadata(), terms, patterns):
            doc.del_xml_metadata()
    doc.save(job["dst"], garbage=4, deflate=True, clean=True)
    doc.close()

    with fitz.open(job["dst"]) as check:
        if any(find(page, terms, patterns) for page in check):
            return LEFTOVER
        if mentions(json.dumps(check.metadata, ensure_ascii=False) + check.get_xml_metadata(), terms, patterns):
            return LEFTOVER
    return 0


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as fh:
        spec = json.load(fh)
    raise SystemExit(main(spec))
