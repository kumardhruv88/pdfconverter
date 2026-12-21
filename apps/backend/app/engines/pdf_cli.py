"""Standalone script: `python -I pdf_cli.py`, with {"call": name, "args": {...}} on stdin.

Runs our own pikepdf code in a process of its own, so that a hostile or huge PDF hits the engine limits
(time, memory) and not the API. Arguments come on stdin because a command line, which holds passwords
here, can be read by other processes. The last line on stdout is {"result": ...} or {"error": code}.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))  # -I leaves our own package out of the path

from app.engines import textlayer  # noqa: E402
from app.engines.base import EngineError, JobContext  # noqa: E402
from app.engines.pikepdf_engines import ENGINES  # noqa: E402


def preflight(paths: list[str], password: str, decrypt: bool, unlocking: bool, repairing: bool) -> list[int]:
    """Page counts. With `decrypt`, a file that opens without a password is replaced by an open copy."""
    import pikepdf

    counts = []
    for path in map(Path, paths):
        decrypted = path.parent / f"{path.name}.decrypted"
        try:
            with pikepdf.open(path, password=password) as pdf:
                counts.append(len(pdf.pages))
                if pdf.is_encrypted and decrypt:
                    if not pdf.allow.extract:  # copying is restricted: remove it with the owner password
                        raise EngineError("PDF_ENCRYPTED")
                    pdf.save(decrypted)
            if decrypted.exists():
                decrypted.replace(path)
        except pikepdf.PasswordError:
            raise EngineError("WRONG_PASSWORD" if unlocking else "PDF_ENCRYPTED") from None
        except pikepdf.PdfError:
            if not repairing:  # that's what repair is for
                raise EngineError("PDF_CORRUPT") from None
            counts.append(0)
    return counts


def engine(id: str, workdir: str, src: str, options: dict[str, Any]) -> list[str]:
    outputs = ENGINES[id].work(JobContext("", Path(workdir)), Path(src), options)
    return [str(p) for p in outputs]


def pdfa_status(src: str) -> str:
    import pikepdf

    with pikepdf.open(src) as pdf, pdf.open_metadata() as meta:
        return str(meta.pdfa_status)


CALLS: dict[str, Any] = {
    "preflight": preflight,
    "engine": engine,
    "pdfa_status": pdfa_status,
    "needs_ocr": lambda src: textlayer.needs_ocr(Path(src)),
    "reveal_ocr_text": lambda src, dst: textlayer.reveal_ocr_text(Path(src), Path(dst)),
    "strip_text": lambda src, dst: textlayer.strip_text(Path(src), Path(dst)),
}

if __name__ == "__main__":
    job = json.load(sys.stdin)
    try:
        reply = {"result": CALLS[job["call"]](**job["args"])}
    except EngineError as e:
        reply = {"error": e.code}
    print("\n" + json.dumps(reply))
