from pathlib import Path

import pytest

from app.engines import EngineError, JobContext, ocr, pdf_to_word
from app.engines.ocr import OcrMyPdf
from app.engines.pdf_to_word import LibreOfficePdfToDocx, Pdf2Docx, prepare
from tests.engines.samples import ocr_layer_pdf, scan_pdf, text_pdf


def ctx(tmp: Path) -> JobContext:
    return JobContext(job_id="j_test", workdir=tmp)


def test_ocr_command(tmp_path: Path) -> None:
    cmd = OcrMyPdf().command(tmp_path / "a.pdf", tmp_path / "b.pdf", ["eng", "hin"], force=False)
    assert "--skip-text" in cmd and "--force-ocr" not in cmd
    assert cmd[cmd.index("-l") + 1] == "eng+hin"
    assert cmd[cmd.index("--output-type") + 1] == "pdf"
    assert "--force-ocr" in OcrMyPdf().command(tmp_path / "a.pdf", tmp_path / "b.pdf", ["eng"], force=True)


def test_missing_language_is_reported_before_running(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ocr, "installed_languages", lambda: frozenset({"eng"}))
    with pytest.raises(EngineError) as e:
        OcrMyPdf().run(ctx(tmp_path), [tmp_path / "a.pdf"], {"languages": ["eng", "tlh"]})
    assert e.value.code == "LANGUAGE_UNAVAILABLE"


def test_libreoffice_import_command(tmp_path: Path) -> None:
    cmd = LibreOfficePdfToDocx().command(tmp_path / "a.pdf", tmp_path, tmp_path / "p")
    assert cmd.index("--infilter=writer_pdf_import") < cmd.index("--convert-to")
    assert cmd[cmd.index("--convert-to") + 1].startswith("docx")


def test_pdf2docx_is_copyleft_and_runs_out_of_process(tmp_path: Path) -> None:
    assert Pdf2Docx.license == "GPL-3.0"
    assert Pdf2Docx().command(tmp_path / "a.pdf", tmp_path / "a.docx")[2].endswith("pdf2docx_cli.py")


def test_text_pdf_skips_ocr(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pdf_to_word._ocr, "convert", lambda *a, **k: pytest.fail("OCR must not run"))
    src = text_pdf(tmp_path / "t.pdf")
    assert prepare(ctx(tmp_path), src, {}) == src


def test_scan_is_ocred_once_across_fallbacks(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []

    def fake_convert(_ctx, _src, dst, languages, force=False):  # type: ignore[no-untyped-def]
        calls.append(languages)
        return ocr_layer_pdf(dst)

    monkeypatch.setattr(pdf_to_word._ocr, "available", lambda: True)
    monkeypatch.setattr(pdf_to_word._ocr, "convert", fake_convert)
    c, src = ctx(tmp_path), scan_pdf(tmp_path / "s.pdf")
    first = prepare(c, src, {"languages": ["hin"]})
    assert first.name.endswith("_text.pdf") and prepare(c, src, {}) == first
    assert calls == [["hin"]]


def test_scan_without_ocr_fails_clearly(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pdf_to_word._ocr, "available", lambda: False)
    with pytest.raises(EngineError) as e:
        prepare(ctx(tmp_path), scan_pdf(tmp_path / "s.pdf"), {})
    assert e.value.code == "OCR_REQUIRED"
