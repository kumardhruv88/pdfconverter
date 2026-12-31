from pathlib import Path

import pikepdf
import pytest
from PIL import Image

from app.engines import EngineError, JobContext
from app.engines.libreoffice import LibreOfficeConvert
from app.engines.pikepdf_engines import PikepdfCompress, PikepdfProtect, PikepdfRepair, PikepdfUnlock


def make_pdf(path: Path, pages: int = 2, image: bool = False) -> Path:
    pdf = pikepdf.new()
    for _ in range(pages):
        pdf.add_blank_page(page_size=(595, 842))
    if image:
        img = Image.effect_noise((2400, 2400), 40).convert("RGB")
        raw = img.tobytes()
        xobj = pikepdf.Stream(pdf, raw)
        xobj.Type, xobj.Subtype = pikepdf.Name.XObject, pikepdf.Name.Image
        xobj.Width, xobj.Height, xobj.BitsPerComponent = 2400, 2400, 8
        xobj.ColorSpace = pikepdf.Name.DeviceRGB
        page = pdf.pages[0]
        page.Resources = pikepdf.Dictionary(XObject=pikepdf.Dictionary(Im0=xobj))
        page.Contents = pikepdf.Stream(pdf, b"q 595 0 0 842 0 0 cm /Im0 Do Q")
    pdf.save(path)
    return path


def ctx(tmp: Path) -> JobContext:
    return JobContext(job_id="j_test", workdir=tmp)


def test_compress_shrinks_big_images(tmp_path: Path) -> None:
    src = make_pdf(tmp_path / "big.pdf", image=True)
    [out] = PikepdfCompress().run(ctx(tmp_path), [src], {"level": "extreme"})
    assert out.stat().st_size < src.stat().st_size / 3
    assert len(pikepdf.open(out).pages) == 2


def test_compress_never_grows(tmp_path: Path) -> None:
    src = make_pdf(tmp_path / "tiny.pdf")
    [out] = PikepdfCompress().run(ctx(tmp_path), [src], {"level": "low"})
    assert out.stat().st_size <= src.stat().st_size


def test_protect_then_unlock(tmp_path: Path) -> None:
    src = make_pdf(tmp_path / "doc.pdf")
    [locked] = PikepdfProtect().run(ctx(tmp_path), [src], {"password": "s3cret"})
    with pytest.raises(pikepdf.PasswordError):
        pikepdf.open(locked)
    with pytest.raises(EngineError) as e:
        PikepdfUnlock().run(ctx(tmp_path), [locked], {"password": "wrong"})
    assert e.value.code == "WRONG_PASSWORD"
    [unlocked] = PikepdfUnlock().run(ctx(tmp_path), [locked], {"password": "s3cret"})
    assert not pikepdf.open(unlocked).is_encrypted


@pytest.mark.parametrize("edit", [True, False])
def test_protect_allows_editing_only_when_asked(tmp_path: Path, edit: bool) -> None:
    src = make_pdf(tmp_path / "doc.pdf")
    [locked] = PikepdfProtect().run(ctx(tmp_path), [src], {"password": "pw", "allowEdit": edit})
    with pikepdf.open(locked, password="pw") as pdf:
        assert pdf.user_password_matched
        assert (pdf.allow.modify_other, pdf.allow.modify_form, pdf.allow.extract) == (edit, edit, False)


def test_encrypted_input_reports_code(tmp_path: Path) -> None:
    src = make_pdf(tmp_path / "doc.pdf")
    [locked] = PikepdfProtect().run(ctx(tmp_path), [src], {"password": "pw"})
    with pytest.raises(EngineError) as e:
        PikepdfCompress().run(ctx(tmp_path), [locked], {})
    assert e.value.code == "PDF_ENCRYPTED"


def test_repair_broken_xref(tmp_path: Path) -> None:
    src = make_pdf(tmp_path / "ok.pdf", pages=3)
    data = src.read_bytes()
    broken = tmp_path / "broken.pdf"
    broken.write_bytes(data[: data.rfind(b"xref")] + b"%%EOF")  # chop the xref table
    [out] = PikepdfRepair().run(ctx(tmp_path), [broken], {})
    assert len(pikepdf.open(out).pages) == 3


def test_garbage_is_corrupt(tmp_path: Path) -> None:
    bad = tmp_path / "bad.pdf"
    bad.write_bytes(b"%PDF-1.7\n garbage")
    with pytest.raises(EngineError) as e:
        PikepdfRepair().run(ctx(tmp_path), [bad], {})
    assert e.value.code == "PDF_CORRUPT"


def test_libreoffice_command_uses_isolated_profile(tmp_path: Path) -> None:
    cmd = LibreOfficeConvert().command(tmp_path / "a.docx", tmp_path / "out", tmp_path / "profile")
    assert "--headless" in cmd and any(c.startswith("-env:UserInstallation=file:") for c in cmd)


def test_extract_images(tmp_path: Path) -> None:
    from app.engines.pikepdf_engines import PikepdfExtractImages

    src = make_pdf(tmp_path / "img.pdf", image=True)
    outs = PikepdfExtractImages().run(ctx(tmp_path), [src], {"mode": "extract"})
    assert len(outs) == 1 and outs[0].exists()
    with pytest.raises(EngineError) as e:
        PikepdfExtractImages().run(ctx(tmp_path), [make_pdf(tmp_path / "plain.pdf")], {"mode": "extract"})
    assert e.value.code == "NO_IMAGES"
