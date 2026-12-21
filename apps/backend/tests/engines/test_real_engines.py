"""Runs the real binaries. Skipped where they aren't installed.

CI runs these inside the Docker image with QUIRE_REQUIRE_ENGINES=1, where a missing engine is a failure.
"""

import os
import re
import zipfile
from pathlib import Path

import pytest

from app.engines import EngineError, GhostscriptCompress, JobContext
from app.engines.libreoffice import LibreOfficeConvert
from app.engines.ocr import OcrMyPdf, installed_languages
from app.engines.pdf_to_word import LibreOfficePdfToDocx, Pdf2Docx
from app.engines.textlayer import needs_ocr
from tests.engines.samples import LINES, ocr_layer_pdf, scan_pdf, text_pdf

pytestmark = pytest.mark.engine


def ctx(tmp: Path) -> JobContext:
    return JobContext(job_id="j_test", workdir=tmp)


def need(engine):  # type: ignore[no-untyped-def]
    if not engine.available():
        if os.environ.get("QUIRE_REQUIRE_ENGINES"):
            pytest.fail(f"{engine.id} is missing from the image")
        pytest.skip(f"{engine.id} is not installed")
    return engine


def docx_text(path: Path) -> str:
    with zipfile.ZipFile(path) as z:
        xml = z.read("word/document.xml").decode()
    return " ".join(re.sub(r"<[^>]+>", " ", xml.replace("</w:t><", "<")).split())


def same(needle: str, haystack: str) -> bool:
    """Engines split words into runs differently, so compare without spaces."""
    return needle.replace(" ", "").lower() in re.sub(r"\s", "", haystack).lower()


@pytest.mark.parametrize("engine", [Pdf2Docx(), LibreOfficePdfToDocx()], ids=lambda e: e.id)
@pytest.mark.parametrize("make", [text_pdf, ocr_layer_pdf], ids=["text", "ocr-layer"])
def test_pdf_to_word_keeps_the_text(tmp_path: Path, engine, make) -> None:  # type: ignore[no-untyped-def]
    [out] = need(engine).run(ctx(tmp_path), [make(tmp_path / "report.pdf")], {})
    assert out.name == "report.docx"
    text = docx_text(out)
    assert all(same(line, text) for line in LINES), text


def test_ocr_makes_a_scan_searchable(tmp_path: Path) -> None:
    pdfium = pytest.importorskip("pypdfium2")
    [out] = need(OcrMyPdf()).run(ctx(tmp_path), [scan_pdf(tmp_path / "scan.pdf")], {"languages": ["eng"]})
    assert not needs_ocr(out)
    text = pdfium.PdfDocument(out)[0].get_textpage().get_text_bounded()
    assert same(LINES[0], text), text


def test_image_ships_every_language_the_web_app_offers() -> None:
    if not os.environ.get("QUIRE_REQUIRE_ENGINES"):
        pytest.skip("only meaningful in the Docker image")
    offered = {"eng", "hin", "spa", "fra", "deu", "por", "ita", "rus", "ara", "chi_sim", "jpn"}
    assert offered <= installed_languages()


def test_ocr_accepts_pdfs_that_already_have_text(tmp_path: Path) -> None:
    [out] = need(OcrMyPdf()).run(ctx(tmp_path), [text_pdf(tmp_path / "t.pdf")], {})
    assert out.stat().st_size > 0


def test_scan_to_word_end_to_end(tmp_path: Path) -> None:
    need(OcrMyPdf())
    [out] = need(Pdf2Docx()).run(ctx(tmp_path), [scan_pdf(tmp_path / "scan.pdf")], {})
    assert same(LINES[0], docx_text(out)), docx_text(out)


def test_office_to_pdf(tmp_path: Path) -> None:
    (tmp_path / "note.txt").write_text("\n".join(LINES), encoding="utf-8")
    [out] = need(LibreOfficeConvert()).run(ctx(tmp_path), [tmp_path / "note.txt"], {})
    assert out.read_bytes().startswith(b"%PDF")


def test_ghostscript_compress(tmp_path: Path) -> None:
    try:
        [out] = need(GhostscriptCompress()).run(ctx(tmp_path), [scan_pdf(tmp_path / "s.pdf")], {"level": "extreme"})
    except EngineError as e:
        pytest.fail(f"{e.code}: {e}")
    assert out.read_bytes().startswith(b"%PDF")
