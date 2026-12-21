import time
from pathlib import Path

import pikepdf
import pytest

from app.engines.textlayer import inspect_page, needs_ocr, reveal_ocr_text, strip_text
from tests.engines.samples import ocr_layer_pdf, scan_pdf, text_pdf


def first_page(path: Path):  # type: ignore[no-untyped-def]
    with pikepdf.open(path) as pdf:
        return inspect_page(pdf.pages[0])


def test_classifies_text_scan_and_ocr_pages(tmp_path: Path) -> None:
    text, scan, ocred = (
        first_page(text_pdf(tmp_path / "t.pdf")),
        first_page(scan_pdf(tmp_path / "s.pdf")),
        first_page(ocr_layer_pdf(tmp_path / "o.pdf")),
    )
    assert text.visible and not text.needs_ocr and not text.ocr_only
    assert scan.needs_ocr and scan.images == 1
    assert ocred.ocr_only and not ocred.needs_ocr


def test_needs_ocr_ignores_blank_pages(tmp_path: Path) -> None:
    pdf = pikepdf.new()
    pdf.add_blank_page()
    pdf.save(tmp_path / "blank.pdf")
    assert not needs_ocr(tmp_path / "blank.pdf")
    assert needs_ocr(scan_pdf(tmp_path / "s.pdf"))


@pytest.mark.parametrize("in_form", [True, False])
def test_reveal_makes_text_visible_and_drops_the_scan(tmp_path: Path, in_form: bool) -> None:
    src, dst = ocr_layer_pdf(tmp_path / "o.pdf", in_form), tmp_path / "out.pdf"
    assert reveal_ocr_text(src, dst) == 1
    page = first_page(dst)
    assert page.visible > 40 and page.hidden == 0 and page.images == 0


def test_reveal_leaves_normal_documents_alone(tmp_path: Path) -> None:
    assert reveal_ocr_text(text_pdf(tmp_path / "t.pdf"), tmp_path / "out.pdf") == 0
    assert not (tmp_path / "out.pdf").exists()


def test_render_mode_is_restored_by_q(tmp_path: Path) -> None:
    pdf = pikepdf.new()
    page = pdf.add_blank_page()
    page.Contents = pikepdf.Stream(pdf, b"q 3 Tr BT (hidden) Tj ET Q BT (shown) Tj ET")
    result = inspect_page(page)
    assert (result.hidden, result.visible) == (6, 5)


def test_self_referencing_form_terminates(tmp_path: Path) -> None:
    pdf = pikepdf.new()
    page = pdf.add_blank_page()
    form = pdf.make_indirect(pikepdf.Stream(pdf, b"3 Tr BT (%s) Tj ET /Me Do" % (b"x" * 50)))
    form.Subtype = pikepdf.Name.Form
    form.Resources = pikepdf.Dictionary(XObject=pikepdf.Dictionary(Me=form))
    page.Resources = pikepdf.Dictionary(XObject=pikepdf.Dictionary(Me=form))
    page.Contents = pikepdf.Stream(pdf, b"/Me Do")
    pdf.save(tmp_path / "loop.pdf")
    assert reveal_ocr_text(tmp_path / "loop.pdf", tmp_path / "out.pdf") == 1


def test_strip_text_keeps_pictures(tmp_path: Path) -> None:
    strip_text(ocr_layer_pdf(tmp_path / "o.pdf"), tmp_path / "bg.pdf")
    page = first_page(tmp_path / "bg.pdf")
    assert (page.visible, page.hidden, page.images) == (0, 0, 1)


def test_forms_that_draw_each_other_are_read_once(tmp_path: Path) -> None:
    pdf = pikepdf.new()
    page = pdf.add_blank_page()
    inner = pdf.make_stream(b"BT (x) Tj ET", Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Form)
    for _ in range(6):  # 30 to the power of 6 without the check
        outer = pdf.make_stream(b"/F Do " * 30, Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Form)
        outer.Resources = pikepdf.Dictionary(XObject=pikepdf.Dictionary(F=inner))
        inner = outer
    page.Resources = pikepdf.Dictionary(XObject=pikepdf.Dictionary(F=inner))
    page.Contents = pdf.make_stream(b"/F Do")
    started = time.monotonic()
    inspect_page(page)
    assert time.monotonic() - started < 2
