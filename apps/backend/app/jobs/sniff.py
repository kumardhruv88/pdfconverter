"""Detect file types from magic bytes, never from extensions or client MIME (docs/08 §2)."""

from __future__ import annotations

import codecs
import struct
import zipfile
import zlib
from pathlib import Path

OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"  # legacy .doc/.xls/.ppt


class UnsafeArchive(ValueError):
    pass


def _check_directory(path: Path, max_entries: int) -> None:
    """Python reads the whole list of entries into memory, so look at how long it says it is first."""
    with path.open("rb") as f:
        f.seek(max(0, path.stat().st_size - 65_557))  # the record is at the end, before a comment of up to 64 KB
        tail = f.read()
    at = tail.rfind(b"PK\x05\x06")
    if at < 0 or len(tail) < at + 22:
        raise UnsafeArchive("no directory")
    entries, size = struct.unpack("<HL", tail[at + 10 : at + 16])
    # 0xFFFF and 0xFFFFFFFF point to ZIP64, which no document we take needs
    if entries > max_entries or size > max_entries * 400:
        raise UnsafeArchive("too many entries")


def _zip_kind(path: Path, max_uncompressed: int, max_entries: int) -> str | None:
    _check_directory(path, max_entries)
    try:
        with zipfile.ZipFile(path) as z:
            infos = z.infolist()
            if len(infos) > max_entries:
                raise UnsafeArchive("too many entries")
            if sum(i.file_size for i in infos) > max_uncompressed:
                raise UnsafeArchive("uncompressed size too large")
            names = {i.filename for i in infos}
            if "[Content_Types].xml" in names:
                for folder, kind in (("word/", "docx"), ("xl/", "xlsx"), ("ppt/", "pptx")):
                    if any(n.startswith(folder) for n in names):
                        return kind
            if "mimetype" in names:  # OpenDocument
                with z.open("mimetype") as f:
                    mt = f.read(100)  # not z.read(): that unpacks all of it
                for word, kind in ((b"text", "docx"), (b"spreadsheet", "xlsx"), (b"presentation", "pptx")):
                    if b"opendocument." + word in mt:
                        return kind
    except zipfile.BadZipFile:
        return None
    except (RuntimeError, NotImplementedError, zlib.error, EOFError) as e:  # encrypted, or an unknown method
        raise UnsafeArchive("unreadable entry") from e
    return None


def sniff(path: Path, *, max_uncompressed: int = 500 * 1_048_576, max_entries: int = 10_000) -> set[str]:
    """Registry type ids this file can be. Empty set = unknown/unsupported."""
    with path.open("rb") as f:
        head = f.read(4096)
    if b"%PDF-" in head[:1024]:
        return {"pdf"}
    if head.startswith(b"\xff\xd8\xff") or head.startswith(b"\x89PNG\r\n\x1a\n") or head[:6] in (b"GIF87a", b"GIF89a"):
        return {"image"}
    if (head[:4] == b"RIFF" and head[8:12] == b"WEBP") or head[:2] == b"BM":
        return {"image"}
    if head.startswith(b"PK\x03\x04"):
        kind = _zip_kind(path, max_uncompressed, max_entries)
        return {kind} if kind else set()
    if head.startswith(OLE):
        return {"docx", "xlsx", "pptx"}  # LibreOffice detects the exact legacy format
    if head.startswith(b"{\\rtf"):
        return {"docx"}
    if b"\x00" not in head:
        try:
            # not final: the 4096th byte can fall in the middle of a letter
            text = codecs.getincrementaldecoder("utf-8")().decode(head)
        except UnicodeDecodeError:
            return set()
        low = text.lstrip("\ufeff").lstrip().lower()
        if low.startswith("<"):
            # other markup would reach LibreOffice, which opens far more kinds of XML than we want
            return {"html"} if "<html" in low or "<!doctype html" in low else set()
        return {"docx", "xlsx"}  # plain text / CSV
    return set()
