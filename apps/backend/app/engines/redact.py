"""True redaction with PyMuPDF (AGPL-3.0), in its own process. See redact_cli.py."""

from __future__ import annotations

import json
import re
import sys
from importlib.util import find_spec
from pathlib import Path
from typing import Any

from app.engines import isolated
from app.engines.base import EngineError, JobContext, run_engine
from app.engines.ocr import DEFAULT_LANGUAGES, OcrMyPdf

CLI = Path(__file__).with_name("redact_cli.py")
EXIT_CODES = {21: "NOTHING_TO_REDACT", 22: "REDACTION_INCOMPLETE", 23: "VALIDATION_ERROR"}
MAX_BOXES = 2000


def parse_boxes(raw: Any) -> list[dict[str, float]]:
    """Boxes are fractions of the page as displayed, from its top-left corner. Pages start at 1."""
    boxes = []
    if not isinstance(raw, list) or len(raw) > MAX_BOXES:
        raise EngineError("VALIDATION_ERROR", "boxes must be a list")
    for b in raw:
        try:
            box = {k: float(b[k]) for k in ("x", "y", "w", "h")} | {"page": int(b["page"])}
        except (KeyError, TypeError, ValueError) as e:
            raise EngineError("VALIDATION_ERROR", "bad box") from e
        if not (0 <= box["x"] <= 1 and 0 <= box["y"] <= 1 and 0 < box["w"] <= 1 and 0 < box["h"] <= 1):
            raise EngineError("VALIDATION_ERROR", "box outside the page")
        boxes.append(box)
    return boxes


class PyMuPdfRedact:
    id = "pymupdf-redact"
    license = "AGPL-3.0"

    def available(self) -> bool:
        return find_spec("fitz") is not None

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        src = inputs[0]
        terms = [t for t in options.get("terms") or [] if t.strip()]
        regex = [r for r in options.get("regex") or [] if r]
        boxes = parse_boxes(options.get("boxes") or [])
        if not (terms or regex or boxes):
            raise EngineError("VALIDATION_ERROR", "nothing to redact was given")
        for pattern in regex:
            try:
                re.compile(pattern)
            except re.error as e:
                raise EngineError("VALIDATION_ERROR", "invalid regular expression") from e
        dst = ctx.workdir / "out" / f"{src.stem}_redacted.pdf"
        work = ctx.workdir / "tmp"
        work.mkdir(parents=True, exist_ok=True)
        dst.parent.mkdir(parents=True, exist_ok=True)
        if (terms or regex) and isolated.call("needs_ocr", cwd=work, timeout_s=ctx.timeout_s, src=src):
            # searching a scan without OCR would find nothing and look like success
            ocr = OcrMyPdf()
            if not ocr.available():
                raise EngineError("OCR_REQUIRED", "scanned PDF, but OCR is not installed")
            ctx.report(0.05, "Recognizing text")
            ocr_ctx = JobContext(ctx.job_id, ctx.workdir, max(ctx.timeout_s, 600))
            languages = options.get("languages") or DEFAULT_LANGUAGES
            # keep the page geometry: the user's boxes were drawn on the original
            src = ocr.convert(ocr_ctx, src, work / "ocr.pdf", languages, straighten=False)
        job = {
            "src": str(src),
            "dst": str(dst),
            "terms": terms,
            "regex": regex,
            "boxes": boxes,
            "strip": bool(options.get("stripMetadata", True)),
        }
        spec = work / "redact.json"
        spec.write_text(json.dumps(job), encoding="utf-8")
        ctx.report(0.5, "Removing content")
        try:
            run_engine(
                [sys.executable, "-I", str(CLI), str(spec)],
                cwd=ctx.workdir,
                timeout_s=ctx.timeout_s,
                exit_codes=EXIT_CODES,
            )
        except EngineError:
            dst.unlink(missing_ok=True)  # never leave a half-redacted file around
            raise
        finally:
            spec.unlink(missing_ok=True)  # it holds the words the user wants gone
        return [dst]
