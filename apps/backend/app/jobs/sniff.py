"""Detect file types from magic bytes, never from extensions or client MIME (docs/08 §2)."""

from __future__ import annotations

import zipfile
from pathlib import Path

OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"  # legacy .doc/.xls/.ppt


class UnsafeArchive(ValueError):
    pass


def _zip_kind(path: Path, max_uncompressed: int, max_entries: int) -> str | None:
    try:
        with zipfile.ZipFile(path) as z:
            infos = z.infolist()
            if len(infos) > max_entries:
                raise UnsafeArchive("too many entries")
            if sum(i.file_size for i in infos) > max_uncompressed:
                raise UnsafeArchive("uncompressed size too large")
            names = {i.filename for i in infos}
    except zipfile.BadZipFile:
        return None
    if "[Content_Types].xml" in names:
        if any(n.startswith("word/") for n in names):
            return "docx"
        if any(n.startswith("xl/") for n in names):
            return "xlsx"
        if any(n.startswith("ppt/") for n in names):
            return "pptx"
    if "mimetype" in names:  # OpenDocument
        with zipfile.ZipFile(path) as z:
            mt = z.read("mimetype")[:100]
        if b"opendocument.text" in mt:
            return "docx"
        if b"opendocument.spreadsheet" in mt:
            return "xlsx"
        if b"opendocument.presentation" in mt:
            return "pptx"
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
            text = head.decode("utf-8")
        except UnicodeDecodeError:
            return set()
        low = text.lstrip().lower()
        if low.startswith(("<!doctype html", "<html")):
            return {"html"}
        return {"docx", "xlsx"}  # plain text / CSV
    return set()
