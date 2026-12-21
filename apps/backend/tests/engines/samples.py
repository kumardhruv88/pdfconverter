"""Small PDFs generated for the engine tests (no binary fixtures in git)."""

from pathlib import Path

import pikepdf
from PIL import Image, ImageDraw, ImageFont

LINES = ["Quarterly report for the north region", "Revenue increased by twelve percent", "Prepared by the finance team"]


def _font(pdf: pikepdf.Pdf) -> pikepdf.Dictionary:
    helvetica = pikepdf.Dictionary(Type=pikepdf.Name.Font, Subtype=pikepdf.Name.Type1, BaseFont=pikepdf.Name.Helvetica)
    return pikepdf.Dictionary(F1=pdf.make_indirect(helvetica))


def _text_ops(mode: int) -> bytes:
    body = b" ".join(b"(%s) Tj 0 -24 Td" % line.encode() for line in LINES)
    return b"BT /F1 14 Tf %d Tr 60 700 Td " % mode + body + b" ET"


def _image(pdf: pikepdf.Pdf) -> pikepdf.Object:
    xobj = pikepdf.Stream(pdf, b"\xee" * (60 * 80))
    xobj.Type, xobj.Subtype = pikepdf.Name.XObject, pikepdf.Name.Image
    xobj.Width, xobj.Height, xobj.BitsPerComponent = 60, 80, 8
    xobj.ColorSpace = pikepdf.Name.DeviceGray
    return pdf.make_indirect(xobj)


def text_pdf(path: Path) -> Path:
    pdf = pikepdf.new()
    page = pdf.add_blank_page(page_size=(595, 842))
    page.Resources = pikepdf.Dictionary(Font=_font(pdf))
    page.Contents = pikepdf.Stream(pdf, _text_ops(0))
    pdf.save(path)
    return path


def ocr_layer_pdf(path: Path, in_form: bool = True) -> Path:
    """What OCRmyPDF produces: a page image plus invisible text, usually inside a form XObject."""
    pdf = pikepdf.new()
    page = pdf.add_blank_page(page_size=(595, 842))
    xobjects = pikepdf.Dictionary(Im0=_image(pdf))
    draw_image = b"q 595 0 0 842 0 0 cm /Im0 Do Q "
    if in_form:
        form = pikepdf.Stream(pdf, _text_ops(3))
        form.Type, form.Subtype = pikepdf.Name.XObject, pikepdf.Name.Form
        form.BBox = pikepdf.Array([0, 0, 595, 842])
        form.Resources = pikepdf.Dictionary(Font=_font(pdf))
        xobjects.Ocr = pdf.make_indirect(form)
        page.Contents = pikepdf.Stream(pdf, draw_image + b"q /Ocr Do Q")
        page.Resources = pikepdf.Dictionary(XObject=xobjects)
    else:
        page.Contents = pikepdf.Stream(pdf, draw_image + _text_ops(3))
        page.Resources = pikepdf.Dictionary(XObject=xobjects, Font=_font(pdf))
    pdf.save(path)
    return path


def scan_pdf(path: Path) -> Path:
    """A picture of text, 200 dpi A4: no text layer at all."""
    img = Image.new("L", (1654, 2339), 255)
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=52)
    for i, line in enumerate(LINES):
        draw.text((150, 250 + i * 110), line, fill=0, font=font)
    img.save(path, "PDF", resolution=200)
    return path


def table_pdf(
    path: Path, rows: list[list[str]], pages: int = 1, title: str = "", bullets: list[str] | None = None
) -> Path:
    """A ruled table, optionally under a heading and a bullet list."""
    pdf = pikepdf.new()

    def text(x: float, y: float, size: int, value: str) -> bytes:
        for ch in "\\()":
            value = value.replace(ch, "\\" + ch)
        return b"BT /F1 %d Tf %d %d Td (%s) Tj ET\n" % (size, x, y, value.encode("latin-1"))

    for _ in range(pages):
        ops = b""
        if title:
            ops += text(60, 760, 24, title)
        for i, item in enumerate(bullets or []):
            ops += text(60, 720 - 16 * i, 11, f"- {item}")
        top, cw, rh = 640, 120, 24
        right, bottom = 60 + cw * len(rows[0]), top - rh * len(rows)
        for i in range(len(rows) + 1):
            ops += b"60 %d m %d %d l S\n" % (top - i * rh, right, top - i * rh)
        for j in range(len(rows[0]) + 1):
            ops += b"%d %d m %d %d l S\n" % (60 + j * cw, top, 60 + j * cw, bottom)
        for i, row in enumerate(rows):
            for j, value in enumerate(row):
                ops += text(66 + j * cw, top - rh * (i + 1) + 8, 11, value)
        page = pdf.add_blank_page(page_size=(595, 842))
        page.Resources = pikepdf.Dictionary(Font=_font(pdf))
        page.Contents = pikepdf.Stream(pdf, ops)
    pdf.save(path)
    return path
