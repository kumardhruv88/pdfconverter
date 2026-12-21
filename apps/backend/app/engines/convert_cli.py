"""Standalone script: `python -I convert_cli.py excel|markdown|powerpoint job.json`.

Permissive libraries only (pdfplumber, openpyxl, python-pptx, pypdfium2). It runs in its own process
so a hostile or huge PDF hits the engine limits, not the API. job.json: {src, dst, ...options}.
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from typing import Any

NO_TEXT = 20  # exit code, see convert.py
_NUMBER = re.compile(r"-?(?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)(?:\.\d+)?")
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")
_BULLET = re.compile(r"^[•◦▪●‣∙·–-]\s+")
_ORDERED = re.compile(r"^(\d{1,3})[.)]\s+")


def clean(text: str | None) -> str:
    return _CONTROL.sub("", text or "").strip()


def visible(page: Any) -> Any:
    """The part of the page a reader shows (CropBox), with coordinates starting at 0,0 of that part."""
    x0, top, x1, bottom = page.bbox
    cx0, ctop, cx1, cbottom = page.cropbox
    box = (max(x0, cx0), max(top, ctop), min(x1, cx1), min(bottom, cbottom))
    return page.crop(box) if box[0] < box[2] and box[1] < box[3] else page


def lines_of(page: Any) -> list[dict[str, Any]]:
    """Text lines with position and dominant font, top to bottom."""
    out = []
    for line in page.extract_text_lines(strip=True, return_chars=True):
        chars = [c for c in line["chars"] if c["text"].strip()]
        text = clean(line["text"])
        if not text or not chars:
            continue
        font = Counter(c["fontname"] for c in chars).most_common(1)[0][0].split("+")[-1]
        color = Counter(str(c.get("non_stroking_color")) for c in chars).most_common(1)[0][0]
        out.append(
            {
                "text": text,
                "x0": line["x0"],
                "x1": line["x1"],
                "top": line["top"],
                "bottom": line["bottom"],
                "size": round(Counter(round(c["size"], 1) for c in chars).most_common(1)[0][0], 1),
                "bold": bool(re.search(r"bold|black|heavy", font, re.I)),
                "italic": bool(re.search(r"italic|oblique", font, re.I)),
                "font": font,
                "color": next(c.get("non_stroking_color") for c in chars if str(c.get("non_stroking_color")) == color),
            }
        )
    return out


# --- Excel -------------------------------------------------------------------------------------


def cell_value(text: str | None) -> str | int | float:
    value = clean(text)
    if _NUMBER.fullmatch(value) and len(value) <= 15:  # Excel keeps 15 digits; longer ones are ids
        plain = value.replace(",", "")
        return float(plain) if "." in plain else int(plain)
    return value


def gap_rows(page: Any) -> list[list[str]]:
    """No ruled tables: split each line into columns wherever there is a wide gap."""
    rows = []
    for line in page.extract_text_lines(strip=True, return_chars=True):
        cells, current, last = [], "", None
        for c in line["chars"]:
            if last is not None and c["x0"] - last > 1.6 * c["size"]:
                cells.append(current)
                current = ""
            elif last is not None and c["x0"] - last > 0.15 * c["size"] and not current.endswith(" "):
                current += " "  # pdfplumber drops the space characters themselves
            current += c["text"]
            if c["text"].strip():
                last = c["x1"]
        cells.append(current)
        rows.append([clean(x) for x in cells])
    return [r for r in rows if any(r)]


def excel(job: dict[str, Any]) -> int:
    import pdfplumber
    from openpyxl import Workbook
    from openpyxl.styles import Font

    tables: list[tuple[str, list[list[Any]]]] = []
    with pdfplumber.open(job["src"]) as pdf:
        for page in pdf.pages:
            for k, table in enumerate(page.extract_tables(), start=1):
                rows = [r for r in table if any(clean(c) for c in r)]
                if len(rows) < 2 or max(map(len, rows)) < 2:
                    continue  # a box around some text, not a table
                header = [clean(c) for c in rows[0]]
                if job["merge"] and tables and [clean(c) for c in tables[-1][1][0]] == header:
                    tables[-1][1].extend(rows[1:])
                else:
                    tables.append((f"Page{page.page_number}_Table{k}", rows))
            page.close()
        if not tables:
            for page in pdf.pages:
                if rows := gap_rows(page):
                    tables.append((f"Page{page.page_number}_Text", rows))
                page.close()
    if not tables:
        return NO_TEXT

    book = Workbook()
    book.remove(book.active)
    for name, rows in tables:
        sheet = book.create_sheet(name[:31])
        widths: Counter[int] = Counter()
        for r, row in enumerate(rows, start=1):
            for c, raw in enumerate(row, start=1):
                value = cell_value(raw)
                cell = sheet.cell(row=r, column=c, value=value)
                if isinstance(value, str):
                    cell.data_type = "s"  # "=..." from an untrusted PDF must never become a formula
                    widths[c] = max(widths[c], min(60, max(map(len, value.split("\n")))))
                if r == 1 and "_Table" in name:
                    cell.font = Font(bold=True)
        for c, width in widths.items():
            sheet.column_dimensions[sheet.cell(row=1, column=c).column_letter].width = max(9, width + 2)
    book.save(job["dst"])
    return 0


# --- Markdown ----------------------------------------------------------------------------------


def md_escape(text: str) -> str:
    text = re.sub(r"([\\`*_\[\]<>])", r"\\\1", text)
    return re.sub(r"^(#+\s|\+\s|>)", r"\\\1", text)


def md_table(rows: list[list[Any]]) -> str:
    width = max(map(len, rows))
    cells = [
        [md_escape(clean(c)).replace("|", "\\|").replace("\n", " ") for c in r] + [""] * (width - len(r)) for r in rows
    ]
    out = ["| " + " | ".join(cells[0]) + " |", "|" + " --- |" * width]
    return "\n".join(out + ["| " + " | ".join(r) + " |" for r in cells[1:]])


def page_blocks(page: Any, body: float, levels: dict[float, int]) -> list[str]:
    tables = [t for t in page.find_tables() if len(t.rows) > 1 and len(t.rows[0].cells) > 1]
    blocks: list[tuple[float, str]] = [(t.bbox[1], md_table(t.extract())) for t in tables]
    para: list[str] = []
    start = last = 0.0

    def flush() -> None:
        if para:
            blocks.append((start, "".join(para)))
            para.clear()

    for line in lines_of(page):
        middle = (line["top"] + line["bottom"]) / 2
        if any(t.bbox[1] <= middle <= t.bbox[3] and t.bbox[0] <= line["x0"] <= t.bbox[2] for t in tables):
            continue
        text = line["text"]
        level = levels.get(line["size"])
        if level:
            flush()
            blocks.append((line["top"], "#" * level + " " + md_escape(text)))
        elif _BULLET.match(text) or _ORDERED.match(text):
            flush()
            start = line["top"]
            number = _ORDERED.match(text)
            marker = f"{number[1]}. " if number else "- "
            para.append(marker + md_escape((_ORDERED if number else _BULLET).sub("", text)))
        else:
            if para and line["top"] - last > 0.8 * body:
                flush()
            if not para:
                start = line["top"]
                bold = line["bold"] and len(text) < 120
                para.append(f"**{md_escape(text)}**" if bold else md_escape(text))
            elif para[-1].endswith("-") and text[:1].islower():
                para[-1] = para[-1][:-1]
                para.append(md_escape(text))
            else:
                para.append(" " + md_escape(text))
        last = line["bottom"]
    flush()
    return [text for _, text in sorted(blocks, key=lambda b: b[0])]


def markdown(job: dict[str, Any]) -> int:
    import pdfplumber

    with pdfplumber.open(job["src"]) as pdf:
        sizes: Counter[float] = Counter()
        for page in pdf.pages:
            for line in lines_of(page):
                sizes[line["size"]] += len(line["text"])
            page.close()
        if not sizes:
            return NO_TEXT
        body = sizes.most_common(1)[0][0]
        larger = sorted((s for s in sizes if s >= body * 1.15), reverse=True)
        levels = {s: min(i, 4) for i, s in enumerate(larger, start=1)}
        parts = []
        for page in pdf.pages:
            parts += page_blocks(page, body, levels)
            parts += [
                f"![Image from page {page.page_number}]({n})" for n in job["images"].get(str(page.page_number), [])
            ]
            page.close()
    text = "\n\n".join(parts)
    text = re.sub(r"(?m)^((?:-|\d+\.) .*)\n\n(?=(?:-|\d+\.) )", r"\1\n", text)  # keep lists tight
    with open(job["dst"], "w", encoding="utf-8", newline="\n") as f:
        f.write(text + "\n")
    return 0


# --- PowerPoint --------------------------------------------------------------------------------


def rgb(color: Any) -> tuple[int, int, int]:
    try:
        v = [float(x) for x in (color if isinstance(color, (list, tuple)) else [color])]
    except (TypeError, ValueError):
        return (0, 0, 0)
    if len(v) == 4:
        v = [(1 - min(1, c)) * (1 - min(1, v[3])) for c in v[:3]]
    elif len(v) == 1:
        v = v * 3
    elif len(v) != 3:
        return (0, 0, 0)
    return tuple(round(255 * min(1, max(0, x))) for x in v)  # type: ignore[return-value]


def font_family(name: str) -> str:
    low = name.lower()
    if re.search(r"courier|mono|consol", low):
        return "Courier New"
    if re.search(r"times|serif|georgia|garamond|roman", low) and "sans" not in low:
        return "Times New Roman"
    return "Arial"


def powerpoint(job: dict[str, Any]) -> int:
    import io

    import pdfplumber
    import pypdfium2 as pdfium
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.enum.text import MSO_ANCHOR
    from pptx.util import Emu, Pt

    emu = 12700  # per point
    backgrounds = pdfium.PdfDocument(job["background"])
    deck = Presentation()
    blank = deck.slide_layouts[6]
    # one slide size per deck: use the first page, and fit the others inside it
    first_w, first_h = backgrounds[0].get_size()
    unit = min(1.0, 4000 / max(first_w, first_h))  # PowerPoint's limit is 56 inches
    deck.slide_width, deck.slide_height = Emu(int(first_w * unit * emu)), Emu(int(first_h * unit * emu))

    with pdfplumber.open(job["src"]) as pdf:
        for i, raw in enumerate(pdf.pages):
            bg = backgrounds[i]
            w, h = bg.get_size()
            k = min(first_w / w, first_h / h) * unit
            dx, dy = (first_w * unit - w * k) / 2, (first_h * unit - h * k) / 2
            slide = deck.slides.add_slide(blank)
            image = bg.render(scale=min(150 / 72, 2400 / max(w, h))).to_pil().convert("RGB")
            if image.getcolors(1) != [(image.width * image.height, (255, 255, 255))]:
                buf = io.BytesIO()
                image.save(buf, "JPEG", quality=88)
                buf.seek(0)
                slide.shapes.add_picture(buf, *(Emu(int(v * emu)) for v in (dx, dy, w * k, h * k)))
            image.close()
            bg.close()
            if job["mode"] == "editable":
                page = visible(raw)
                ox, oy = page.bbox[0], page.bbox[1]
                for line in lines_of(page):
                    height = line["bottom"] - line["top"]
                    left, top = dx + (line["x0"] - ox) * k, dy + (line["top"] - oy) * k
                    width = (line["x1"] - line["x0"]) * k * 1.08 + 4  # substitute fonts can be wider
                    box = slide.shapes.add_textbox(*(Emu(int(v * emu)) for v in (left, top, width, height * k)))
                    frame = box.text_frame
                    frame.word_wrap = False
                    frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
                    frame.vertical_anchor = MSO_ANCHOR.MIDDLE
                    run = frame.paragraphs[0].add_run()
                    run.text = line["text"]
                    run.font.size = Pt(max(1, round(line["size"] * k, 1)))
                    run.font.name = font_family(line["font"])
                    run.font.bold, run.font.italic = line["bold"], line["italic"]
                    run.font.color.rgb = RGBColor(*rgb(line["color"]))
            raw.close()
    deck.save(job["dst"])
    return 0


if __name__ == "__main__":
    with open(sys.argv[2], encoding="utf-8") as fh:
        spec = json.load(fh)
    raise SystemExit({"excel": excel, "markdown": markdown, "powerpoint": powerpoint}[sys.argv[1]](spec))
