"""Conversions and redaction on generated PDFs. Needs only pip packages; skipped where missing."""

from pathlib import Path

import pikepdf
import pytest

from app.engines import EngineError, JobContext
from app.engines.convert import PdfA, PdfConverter
from app.engines.redact import PyMuPdfRedact, parse_boxes
from tests.engines.samples import LINES, scan_pdf, table_pdf, text_pdf
from tests.engines.test_real_engines import need

pytestmark = pytest.mark.engine


def ctx(tmp: Path) -> JobContext:
    return JobContext(job_id="j_test", workdir=tmp)


def test_excel_reads_tables_and_never_writes_formulas(tmp_path: Path) -> None:
    engine = need(PdfConverter("excel", "xlsx"))
    import openpyxl

    rows = [["Item", "Amount", "Code"], ["Paper", "1,250", "007"], ["Ink", "12.5", "=1+1"]]
    [out] = engine.run(ctx(tmp_path), [table_pdf(tmp_path / "t.pdf", rows, pages=2)], {})
    book = openpyxl.load_workbook(out)
    assert book.sheetnames == ["Page1_Table1"]  # same header on page 2: merged
    values = [[c.value for c in r] for r in book.active.iter_rows()]
    assert values[:3] == [["Item", "Amount", "Code"], ["Paper", 1250, "007"], ["Ink", 12.5, "=1+1"]]
    assert len(values) == 5
    assert book.active["C3"].data_type == "s"


def test_excel_without_tables_and_without_text(tmp_path: Path) -> None:
    engine = need(PdfConverter("excel", "xlsx"))
    import openpyxl

    [out] = engine.run(ctx(tmp_path), [text_pdf(tmp_path / "t.pdf")], {})
    assert openpyxl.load_workbook(out).active["A1"].value == LINES[0]
    pdf = pikepdf.new()
    pdf.add_blank_page()
    pdf.save(tmp_path / "blank.pdf")
    (tmp_path / "b").mkdir()
    with pytest.raises(EngineError) as e:
        engine.run(ctx(tmp_path / "b"), [tmp_path / "blank.pdf"], {})
    assert e.value.code == "NO_TEXT"


def test_markdown_has_headings_lists_and_tables(tmp_path: Path) -> None:
    engine = need(PdfConverter("markdown", "md"))
    src = table_pdf(
        tmp_path / "t.pdf", [["Item", "Price"], ["Ink", "3|4"]], title="Annual summary", bullets=["one", "two"]
    )
    [out] = engine.run(ctx(tmp_path), [src], {})
    text = out.read_text(encoding="utf-8")
    assert "# Annual summary" in text
    assert "- one\n- two" in text
    assert "| Item | Price |\n| --- | --- |\n| Ink | 3\\|4 |" in text


@pytest.mark.parametrize("mode", ["editable", "image"])
def test_powerpoint(tmp_path: Path, mode: str) -> None:
    engine = need(PdfConverter("powerpoint", "pptx"))
    from pptx import Presentation

    [out] = engine.run(ctx(tmp_path), [text_pdf(tmp_path / "t.pdf")], {"mode": mode})
    deck = Presentation(out)
    [slide] = deck.slides
    texts = [s.text_frame.text for s in slide.shapes if s.has_text_frame]
    assert texts == (LINES if mode == "editable" else [])
    assert round(deck.slide_width / 12700) == 595
    # editable: the white background is left out, so no picture repeats the text
    assert len(slide.shapes) == (3 if mode == "editable" else 1)


@pytest.mark.parametrize("level", ["1b", "2b", "3b"])
def test_pdfa(tmp_path: Path, level: str) -> None:
    [out] = need(PdfA()).run(ctx(tmp_path), [scan_pdf(tmp_path / "s.pdf")], {"level": level})
    with pikepdf.open(out) as pdf, pdf.open_metadata() as meta:
        assert meta.pdfa_status.lower() == level


def all_bytes(path: Path) -> bytes:
    """Every decoded stream and string: what someone digging in the file could recover."""
    found = []
    with pikepdf.open(path) as pdf:
        for obj in pdf.objects:
            if isinstance(obj, pikepdf.Stream):
                try:
                    found.append(obj.read_bytes())
                except pikepdf.PdfError:
                    found.append(obj.read_raw_bytes())
            found.append(repr(obj).encode())
    return b"\n".join(found)


@pytest.mark.parametrize("rotate", [0, 90, 180, 270])
def test_redaction_removes_terms_and_regex_everywhere(tmp_path: Path, rotate: int) -> None:
    src = text_pdf(tmp_path / "t.pdf")
    with pikepdf.open(src, allow_overwriting_input=True) as pdf:
        pdf.pages[0].Rotate = rotate
        pdf.docinfo["/Title"] = "About Revenue"
        with pdf.open_outline() as outline:
            outline.root.append(pikepdf.OutlineItem("Revenue chapter", 0))
        pdf.save(src)
    assert b"evenue" in all_bytes(src)
    [out] = need(PyMuPdfRedact()).run(
        ctx(tmp_path), [src], {"terms": ["revenue"], "regex": [r"t\w+ percent"], "stripMetadata": False}
    )
    data = all_bytes(out)
    assert b"evenue" not in data and b"twelve" not in data
    assert not list((tmp_path / "tmp").glob("*.json"))


@pytest.mark.parametrize("rotate", [0, 90, 180, 270])
def test_redaction_box_matches_what_the_user_sees(tmp_path: Path, rotate: int) -> None:
    """Box over the first text line, given in the coordinates of the page as displayed."""
    src = text_pdf(tmp_path / "t.pdf")
    with pikepdf.open(src, allow_overwriting_input=True) as pdf:
        pdf.pages[0].Rotate = rotate
        pdf.save(src)
    x, y, w, h = 0.08, (842 - 716) / 842, 0.8, 22 / 842  # upright page: around y = 700
    box = {
        0: (x, y, w, h),
        90: (1 - y - h, x, h, w),
        180: (1 - x - w, 1 - y - h, w, h),
        270: (y, 1 - x - w, h, w),
    }[rotate]
    boxes = [dict(zip("xywh", box, strict=True), page=1)]
    [out] = need(PyMuPdfRedact()).run(ctx(tmp_path), [src], {"boxes": boxes})
    engine = need(PdfConverter("markdown", "md"))
    (tmp_path / "md").mkdir()
    [md] = engine.run(ctx(tmp_path / "md"), [out], {})
    text = md.read_text(encoding="utf-8")
    assert "Quarterly" not in text
    if rotate == 0:
        assert "Revenue increased" in text


def test_redaction_blanks_image_pixels(tmp_path: Path) -> None:
    box = {"page": 1, "x": 0.0, "y": 0.0, "w": 1.0, "h": 0.5}
    [out] = need(PyMuPdfRedact()).run(ctx(tmp_path), [scan_pdf(tmp_path / "s.pdf")], {"boxes": [box]})
    with pikepdf.open(out) as pdf:
        for image in pdf.pages[0].get_images().values():
            top = pikepdf.PdfImage(image).as_pil_image().convert("L").crop((0, 0, 1600, 1100))
            assert len(set(top.getextrema())) == 1  # one flat colour, no letters left


def test_redaction_covers_comments_and_form_fields(tmp_path: Path) -> None:
    src = text_pdf(tmp_path / "t.pdf")
    with pikepdf.open(src, allow_overwriting_input=True) as pdf:
        page = pdf.pages[0]
        n = pikepdf.Name
        notes = [
            pikepdf.Dictionary(
                Type=n.Annot, Subtype=n.Text, Rect=[300, 300 + 40 * i, 320, 320 + 40 * i], Contents=value
            )
            for i, value in enumerate(["call Zebra now", "harmless", "zebra again"])
        ]
        field = pdf.make_indirect(
            pikepdf.Dictionary(
                Type=n.Annot, Subtype=n.Widget, FT=n.Tx, T="who", V="Mr Zebra", Rect=[60, 100, 260, 120], P=page.obj
            )
        )
        page.Annots = pdf.make_indirect(pikepdf.Array([pdf.make_indirect(x) for x in notes] + [field]))
        pdf.Root.AcroForm = pikepdf.Dictionary(Fields=[field], NeedAppearances=True)
        pdf.save(src)
    [out] = need(PyMuPdfRedact()).run(ctx(tmp_path), [src], {"terms": ["zebra"]})
    data = all_bytes(out)
    assert b"ebra" not in data
    assert b"harmless" in data


def test_redaction_reports_no_match(tmp_path: Path) -> None:
    with pytest.raises(EngineError) as e:
        need(PyMuPdfRedact()).run(ctx(tmp_path), [text_pdf(tmp_path / "t.pdf")], {"terms": ["zebra"]})
    assert e.value.code == "NOTHING_TO_REDACT"
    assert not list((tmp_path / "out").glob("*"))


@pytest.mark.parametrize(
    "bad", ["x", [{}], [{"page": 1, "x": 2, "y": 0, "w": 1, "h": 1}], [{"page": 1, "x": 0, "y": 0, "w": 0, "h": 1}]]
)
def test_bad_boxes_are_rejected(bad) -> None:  # type: ignore[no-untyped-def]
    with pytest.raises(EngineError):
        parse_boxes(bad)
