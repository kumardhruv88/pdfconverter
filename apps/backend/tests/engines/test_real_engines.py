"""Runs the real binaries. Skipped where they aren't installed.

CI runs these inside the Docker image with QUIRE_REQUIRE_ENGINES=1, where a missing engine is a failure.
"""

import http.server
import os
import re
import threading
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


def test_office_never_fetches_what_a_document_links_to(tmp_path: Path) -> None:
    hits: list[str] = []

    class Spy(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            hits.append(self.path)
            self.send_error(404)

        do_HEAD = do_OPTIONS = do_PROPFIND = do_GET

        def log_message(self, *args: object) -> None:
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Spy)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    link = f"http://127.0.0.1:{server.server_port}/secret.png"
    names = {
        "office": "urn:oasis:names:tc:opendocument:xmlns:office:1.0",
        "text": "urn:oasis:names:tc:opendocument:xmlns:text:1.0",
        "draw": "urn:oasis:names:tc:opendocument:xmlns:drawing:1.0",
        "svg": "urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0",
        "xlink": "http://www.w3.org/1999/xlink",
    }
    spaces = " ".join(f'xmlns:{k}="{v}"' for k, v in names.items())
    with zipfile.ZipFile(tmp_path / "linked.odt", "w") as z:
        z.writestr("mimetype", "application/vnd.oasis.opendocument.text")
        z.writestr(
            "META-INF/manifest.xml",
            '<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0">'
            '<manifest:file-entry manifest:full-path="/"'
            ' manifest:media-type="application/vnd.oasis.opendocument.text"/>'
            '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>'
            "</manifest:manifest>",
        )
        z.writestr(
            "content.xml",
            f'<office:document-content {spaces} office:version="1.2"><office:body><office:text><text:p>Hello'
            '<draw:frame svg:width="3cm" svg:height="3cm" text:anchor-type="as-char">'
            f'<draw:image xlink:href="{link}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>'
            "</draw:frame></text:p></office:text></office:body></office:document-content>",
        )
    try:
        [out] = need(LibreOfficeConvert()).run(ctx(tmp_path), [tmp_path / "linked.odt"], {})
    finally:
        server.shutdown()
    assert out.read_bytes().startswith(b"%PDF")
    assert hits == []


def test_excel_fits_each_sheet_on_one_page(tmp_path: Path) -> None:
    pikepdf = pytest.importorskip("pikepdf")
    (tmp_path / "long.csv").write_text("\n".join(f"{i},{i * 2}" for i in range(300)), encoding="utf-8")
    pages = []
    for fit in (False, True):
        [out] = need(LibreOfficeConvert()).run(ctx(tmp_path), [tmp_path / "long.csv"], {"fitToPage": fit})
        with pikepdf.open(out) as pdf:
            pages.append(len(pdf.pages))
    assert pages[0] > 1 and pages[1] == 1
