"""Standalone script: `python -I translate_cli.py extract|write job.json`. Uses PyMuPDF (AGPL-3.0), so it
only runs as its own process (ADR-0002).

extract: text blocks with position and style -> JSON. write: puts translations where the blocks were.
Pictures, lines and page size stay as they are.
"""

from __future__ import annotations

import html
import json
import re
import sys
from collections import Counter
from typing import Any

RTL = {"ar", "ur"}


def join_lines(lines: list[str]) -> str:
    out = ""
    for line in (" ".join(x.split()) for x in lines):
        if out.endswith("-") and line[:1].islower():
            out = out[:-1] + line
        elif line:
            out = f"{out} {line}" if out else line
    return out


def blocks_of(page: Any) -> list[dict[str, Any]]:
    out = []
    for block in page.get_text("dict")["blocks"]:
        lines = [x for x in block.get("lines", []) if any(s["text"].strip() for s in x["spans"])]
        if not lines or any(abs(x["dir"][0] - 1) > 0.01 for x in lines):
            continue  # pictures, and text that runs sideways
        text = join_lines(["".join(s["text"] for s in x["spans"]) for x in lines])
        if not re.search(r"[^\W\d_]", text):
            continue  # numbers and symbols need no translation
        spans = [s for x in lines for s in x["spans"] if s["text"].strip()]
        weight = Counter[tuple[float, int, bool]]()
        for s in spans:
            weight[(round(s["size"], 1), s["color"], bool(s["flags"] & 16))] += len(s["text"])
        (size, color, bold), _ = weight.most_common(1)[0]
        x0, y0, x1, y1 = block["bbox"]
        middle = [(x["bbox"][0] + x["bbox"][2]) / 2 for x in lines]
        lefts = [x["bbox"][0] for x in lines]
        centred = len(lines) > 1 and max(middle) - min(middle) < 2 and max(lefts) - min(lefts) > 4
        out.append(
            {
                "page": page.number,
                "text": text,
                "bbox": [x0, y0, x1, y1],
                "lines": [x["bbox"] for x in lines],
                "size": size,
                "color": f"#{color:06x}",
                "bold": bold,
                "centred": centred,
            }
        )
    return out


def open_upright(path: str) -> Any:
    import fitz

    doc = fitz.open(path)
    for page in doc:
        page.remove_rotation()  # looks the same, but text coordinates become plain
    return doc


def extract(job: dict[str, Any]) -> int:
    with open_upright(job["src"]) as doc:
        blocks = [b for page in doc for b in blocks_of(page)]
    with open(job["blocks"], "w", encoding="utf-8") as f:
        json.dump(blocks, f)
    return 0


def write(job: dict[str, Any]) -> int:
    import fitz

    with open(job["blocks"], encoding="utf-8") as f:
        blocks = [b for b in json.load(f) if b.get("translation")]
    rtl = job["target"] in RTL
    with open_upright(job["src"]) as doc:
        for page in doc:
            mine = [b for b in blocks if b["page"] == page.number]
            if not mine:
                continue
            for b in mine:
                for x0, y0, x1, y1 in b["lines"]:
                    # a little less than the line height, so neighbours keep their letters
                    inset = (y1 - y0) * 0.15
                    page.add_redact_annot(fitz.Rect(x0, y0 + inset, x1, y1 - inset), fill=False)
            page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE, graphics=fitz.PDF_REDACT_LINE_ART_NONE)
            for b in mine:
                x0, y0, x1, y1 = b["bbox"]
                if len(b["lines"]) == 1 and not rtl:
                    x1 = min(page.rect.x1 - 10, x1 + (x1 - x0) * 0.15)  # one-liners may grow a little
                align = "center" if b["centred"] else "right" if rtl else "left"
                style = (
                    f"font-family:sans-serif;font-size:{b['size']}px;color:{b['color']};line-height:1.15;"
                    f"margin:0;text-align:{align};font-weight:{'bold' if b['bold'] else 'normal'}"
                )
                body = html.escape(b["translation"])
                page.insert_htmlbox(
                    fitz.Rect(x0, y0, x1, y1 + b["size"] * 0.3),
                    f'<p dir="{"rtl" if rtl else "ltr"}" style="{style}">{body}</p>',
                    scale_low=0,  # shrink until it fits: never drop text
                )
        doc.subset_fonts()
        doc.save(job["dst"], garbage=3, deflate=True)
    return 0


if __name__ == "__main__":
    with open(sys.argv[2], encoding="utf-8") as fh:
        spec = json.load(fh)
    raise SystemExit({"extract": extract, "write": write}[sys.argv[1]](spec))
