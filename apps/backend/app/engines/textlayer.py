"""Find out which pages are scans, and turn an OCR layer into normal text (pikepdf only).

OCR adds *invisible* text (render mode 3) behind the page image. PDF to Word engines skip
invisible text, so a scan would convert to a document full of pictures. `reveal_ocr_text`
makes that text visible and drops the scan image on those pages.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

SHOW = {"Tj", "TJ", "'", '"'}
INVISIBLE = 3
MAX_DEPTH = 6  # form XObjects can nest (or loop, in hostile files)
MIN_OCR_BYTES = 40  # fewer: probably a photo with a word in it, so keep the picture


@dataclass
class PageText:
    visible: int = 0  # bytes of shown text, not characters: enough to compare amounts
    hidden: int = 0
    images: int = 0

    @property
    def needs_ocr(self) -> bool:
        return bool(self.images) and not self.visible and not self.hidden

    @property
    def ocr_only(self) -> bool:
        return not self.visible and self.hidden >= MIN_OCR_BYTES


def _shown_bytes(operands: Any) -> int:
    import pikepdf

    total = 0
    for op in operands:
        if isinstance(op, pikepdf.String):
            total += len(bytes(op).strip())
        elif isinstance(op, pikepdf.Array):
            total += sum(len(bytes(x).strip()) for x in op if isinstance(x, pikepdf.String))
    return total


def _xobject(resources: Any, name: Any) -> Any:
    try:
        return resources.XObject[str(name)]
    except (AttributeError, KeyError, TypeError, ValueError):
        return None


def _scan(stream: Any, resources: Any, out: PageText, mode: int, depth: int, seen: set[Any]) -> None:
    import pikepdf

    stack: list[int] = []
    for operands, operator in pikepdf.parse_content_stream(stream):
        op = str(operator)
        if op == "q":
            stack.append(mode)
        elif op == "Q":
            mode = stack.pop() if stack else mode
        elif op == "Tr" and operands:
            mode = int(operands[0])
        elif op in SHOW:
            n = _shown_bytes(operands)
            if mode == INVISIBLE:
                out.hidden += n
            else:
                out.visible += n
        elif op == "INLINE IMAGE":
            out.images += 1
        elif op == "Do" and operands:
            xobj = _xobject(resources, operands[0])
            if xobj is None:
                continue
            subtype = str(xobj.get("/Subtype", ""))
            if subtype == "/Image":
                out.images += 1
            elif subtype == "/Form" and depth < MAX_DEPTH:
                # once is enough: forms that draw each other many times would take hours
                key = (xobj.objgen, mode == INVISIBLE)
                if key not in seen:
                    seen.add(key)
                    _scan(xobj, xobj.get("/Resources", resources), out, mode, depth + 1, seen)


def inspect_page(page: Any) -> PageText:
    import pikepdf

    out = PageText()
    try:
        _scan(page, page.resources, out, 0, 0, set())
    except (pikepdf.PdfError, AttributeError, TypeError, ValueError):
        out.visible += 1  # unreadable content stream: treat as text, leave the page alone
    return out


def needs_ocr(path: Path) -> bool:
    import pikepdf

    with pikepdf.open(path) as pdf:
        return any(inspect_page(page).needs_ocr for page in pdf.pages)


def _rewrite(stream: Any, resources: Any, seen: set[tuple[int, int]], depth: int, drop_text: bool = False) -> bytes:
    """Make hidden text visible and drop images, or with `drop_text` do the reverse: images only."""
    import pikepdf

    kept = []
    for instruction in pikepdf.parse_content_stream(stream):
        operands, operator = instruction
        op = str(operator)
        if drop_text and op in SHOW:
            continue
        if op == "INLINE IMAGE" and not drop_text:
            continue
        if op == "Tr" and operands and int(operands[0]) == INVISIBLE:
            kept.append(([0], pikepdf.Operator("Tr")))
            continue
        if op == "Do" and operands:
            xobj = _xobject(resources, operands[0])
            subtype = str(xobj.get("/Subtype", "")) if xobj is not None else ""
            if subtype == "/Image" and not drop_text:
                continue
            if subtype == "/Form" and depth < MAX_DEPTH and xobj.objgen not in seen:
                seen.add(xobj.objgen)
                xobj.write(_rewrite(xobj, xobj.get("/Resources", resources), seen, depth + 1, drop_text))
        kept.append(instruction)
    return pikepdf.unparse_content_stream(kept)


def reveal_ocr_text(src: Path, dst: Path) -> int:
    """Write `dst` with OCR text visible on scanned pages. Returns the number of pages changed."""
    import pikepdf

    changed = 0
    seen: set[tuple[int, int]] = set()
    with pikepdf.open(src) as pdf:
        for page in pdf.pages:
            if inspect_page(page).ocr_only:
                page.obj.Contents = pdf.make_stream(_rewrite(page, page.resources, seen, 0))
                changed += 1
        if changed:
            pdf.save(dst)
    return changed


def strip_text(src: Path, dst: Path) -> None:
    """Copy of the PDF without any text: the backdrop for editable PowerPoint slides."""
    import pikepdf

    seen: set[tuple[int, int]] = set()
    with pikepdf.open(src) as pdf:
        for page in pdf.pages:
            try:
                page.obj.Contents = pdf.make_stream(_rewrite(page, page.resources, seen, 0, drop_text=True))
            except (pikepdf.PdfError, AttributeError, TypeError, ValueError):
                continue  # unreadable content stream: leave the page as it is
        pdf.save(dst)
