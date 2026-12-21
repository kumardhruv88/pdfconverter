"""PDF → Excel, Markdown, PowerPoint (pdfplumber, openpyxl, python-pptx; all MIT) and PDF/A."""

from __future__ import annotations

import json
import sys
from importlib.util import find_spec
from pathlib import Path
from typing import Any

from app.engines import isolated
from app.engines.base import EngineError, JobContext, run_engine
from app.engines.ghostscript import GhostscriptCompress
from app.engines.ocr import OcrMyPdf
from app.engines.pdf_to_word import prepare
from app.engines.pikepdf_engines import PikepdfExtractImages

CLI = Path(__file__).with_name("convert_cli.py")
EXIT_CODES = {20: "NO_TEXT"}


class PdfConverter:
    """One adapter per output format, all served by convert_cli.py."""

    license = "MIT"

    def __init__(self, target: str, suffix: str) -> None:
        self.target, self.suffix = target, suffix
        self.id = f"pdfplumber-{target}"

    def available(self) -> bool:
        return all(find_spec(m) for m in ("pdfplumber", "openpyxl", "pptx", "pypdfium2"))

    def _job(self, ctx: JobContext, src: Path, options: dict[str, Any]) -> tuple[dict[str, Any], list[Path]]:
        if self.target == "excel":
            source = prepare(ctx, src, options)
            return {"src": str(source), "merge": bool(options.get("mergeSameHeader", True))}, []
        if self.target == "markdown":
            images: list[Path] = []
            if options.get("images"):
                try:
                    images = PikepdfExtractImages().run(ctx, [src], {"mode": "extract"})
                except EngineError as e:
                    if e.code != "NO_IMAGES":
                        raise
            by_page: dict[str, list[str]] = {}
            for p in images:  # named {stem}_p{page:03d}_{k}.ext
                by_page.setdefault(str(int(p.stem.rsplit("_", 2)[1][1:])), []).append(p.name.replace(" ", "%20"))
            return {"src": str(prepare(ctx, src, options)), "images": by_page}, images
        if options.get("mode", "editable") == "image":
            return {"src": str(src), "background": str(src), "mode": "image"}, []
        source = prepare(ctx, src, options)
        background = ctx.workdir / "tmp" / "background.pdf"
        isolated.call("strip_text", cwd=ctx.workdir, timeout_s=ctx.timeout_s, src=source, dst=background)
        return {"src": str(source), "background": str(background), "mode": "editable"}, []

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        src = inputs[0]
        dst = ctx.workdir / "out" / f"{src.stem}.{self.suffix}"
        for folder in ("out", "tmp"):
            (ctx.workdir / folder).mkdir(parents=True, exist_ok=True)
        job, extra = self._job(ctx, src, options)
        spec = ctx.workdir / "tmp" / "convert.json"
        spec.write_text(json.dumps({**job, "dst": str(dst)}), encoding="utf-8")
        ctx.report(0.5, "Building the document")
        run_engine(
            [sys.executable, "-I", str(CLI), self.target, str(spec)],
            cwd=ctx.workdir,
            timeout_s=ctx.timeout_s,
            env={"OPENBLAS_NUM_THREADS": "1"},
            exit_codes=EXIT_CODES,
        )
        return [dst, *extra]


class PdfA:
    """OCRmyPDF's PDF/A pipeline (Ghostscript plus colour profile and metadata), with OCR switched off."""

    id = "ocrmypdf-pdfa"
    license = "AGPL-3.0"  # because of Ghostscript

    def available(self) -> bool:
        return OcrMyPdf().available() and GhostscriptCompress().available()

    def command(self, src: Path, dst: Path, level: str) -> list[str]:
        cmd = [sys.executable, "-I", "-m", "ocrmypdf", "--skip-text", "--tesseract-timeout", "0"]
        return [*cmd, "--output-type", f"pdfa-{level[0]}", "--jobs", "1", "--quiet", str(src), str(dst)]

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        level = options.get("level", "2b")
        dst = ctx.workdir / "out" / f"{inputs[0].stem}_pdfa.pdf"
        dst.parent.mkdir(parents=True, exist_ok=True)
        run_engine(
            self.command(inputs[0], dst, level),
            cwd=ctx.workdir,
            timeout_s=ctx.timeout_s,
            exit_codes={3: "ENGINE_UNAVAILABLE", 8: "PDF_ENCRYPTED", 10: "PDFA_FAILED"},
        )
        status = isolated.call("pdfa_status", cwd=ctx.workdir, timeout_s=ctx.timeout_s, src=dst)
        if status.lower() != level:  # the converter gave up on conformance
            raise EngineError("PDFA_FAILED", f"result is '{status}', not {level}")
        return [dst]
