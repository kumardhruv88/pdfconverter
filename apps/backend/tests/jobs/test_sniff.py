import io
import tracemalloc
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


def odf(*, mimetype: bytes = b"application/vnd.oasis.opendocument.text", entries: int = 0) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("mimetype", mimetype)
        for i in range(entries):
            z.writestr(f"e{i}", b"")
    return buf.getvalue()


def test_opendocument_reads_only_the_start_of_its_type(tmp_path: Path) -> None:
    assert sniff(write(tmp_path, "a.odt", odf())) == {"docx"}
    big = b"application/vnd.oasis.opendocument.text" + b" " * 50_000_000
    tracemalloc.start()
    assert sniff(write(tmp_path, "b.odt", odf(mimetype=big))) == {"docx"}
    peak = tracemalloc.get_traced_memory()[1]
    tracemalloc.stop()
    assert peak < 5_000_000


def test_zip_with_too_many_entries_is_refused_before_reading_them(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    many = write(tmp_path, "m", odf(entries=300))
    monkeypatch.setattr(zipfile.ZipFile, "__init__", lambda *a, **k: pytest.fail("the list was read"))
    with pytest.raises(UnsafeArchive):
        sniff(many, max_entries=100)


def test_encrypted_entry_is_unsafe(tmp_path: Path) -> None:
    data = bytearray(odf())
    data[6] |= 1  # flags of the entry, here and in the directory
    data[data.rfind(b"PK\x01\x02") + 8] |= 1
    with pytest.raises(UnsafeArchive):
        sniff(write(tmp_path, "e", bytes(data)))


def test_text_in_any_language_and_other_markup(tmp_path: Path) -> None:
    for shift in range(3):  # a letter of three bytes on the border of what is read
        page = "<!doctype html>" + "x" * shift + "नमस्ते " * 400
        assert sniff(write(tmp_path, "h", page.encode())) == {"html"}
    assert sniff(write(tmp_path, "b", "\ufeff<!-- hi -->\n<html>".encode())) == {"html"}
    assert sniff(write(tmp_path, "x", b'<?xml version="1.0"?><html xmlns="x">')) == {"html"}
    flat = b'<?xml version="1.0"?><office:document xmlns:office="urn:x">'
    assert sniff(write(tmp_path, "f.fodt", flat)) == set()
