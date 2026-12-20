import io
import zipfile
from pathlib import Path

import pytest

from app.jobs.sniff import UnsafeArchive, sniff


def write(tmp: Path, name: str, data: bytes) -> Path:
    p = tmp / name
    p.write_bytes(data)
    return p


def ooxml(folder: str, extra: dict[str, bytes] | None = None) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr(f"{folder}/document.xml", "<x/>")
        for k, v in (extra or {}).items():
            z.writestr(k, v)
    return buf.getvalue()


def test_pdf_and_images(tmp_path: Path) -> None:
    assert sniff(write(tmp_path, "a", b"%PDF-1.7\n...")) == {"pdf"}
    assert sniff(write(tmp_path, "b", b"\x89PNG\r\n\x1a\n....")) == {"image"}
    assert sniff(write(tmp_path, "c", b"\xff\xd8\xff\xe0....")) == {"image"}


def test_extension_is_ignored(tmp_path: Path) -> None:
    assert sniff(write(tmp_path, "evil.pdf", b"MZ\x90\x00\x03")) == set()


def test_office_zip_kinds(tmp_path: Path) -> None:
    assert sniff(write(tmp_path, "d", ooxml("word"))) == {"docx"}
    assert sniff(write(tmp_path, "x", ooxml("xl"))) == {"xlsx"}
    assert sniff(write(tmp_path, "p", ooxml("ppt"))) == {"pptx"}


def test_zip_bomb_rejected(tmp_path: Path) -> None:
    bomb = ooxml("word", {"word/huge.xml": b"0" * 5_000_000})
    with pytest.raises(UnsafeArchive):
        sniff(write(tmp_path, "bomb", bomb), max_uncompressed=1_000_000)


def test_csv_and_html(tmp_path: Path) -> None:
    assert "xlsx" in sniff(write(tmp_path, "c.csv", b"a,b\n1,2\n"))
    assert sniff(write(tmp_path, "h", b"<!DOCTYPE html><html></html>")) == {"html"}
