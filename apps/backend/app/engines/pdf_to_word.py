"""PDF → DOCX. pdf2docx first (better layout, copyleft), LibreOffice as the permissive "basic" mode.

Scanned pages go through OCR first, and their text is made visible (see textlayer.py).
"""

from __future__ import annotations

import sys
from importlib.util import find_spec
from pathlib import Path
from typing import Any

from app.engines import isolated
from app.engines.base import EngineError, JobContext, run_engine
from app.engines.libreoffice import LibreOfficeConvert, locked_profile
from app.engines.ocr import DEFAULT_LANGUAGES, OcrMyPdf

CLI = Path(__file__).with_name("pdf2docx_cli.py")
OCR_TIMEOUT_S = 600
_ocr = OcrMyPdf()


def _prepare(ctx: JobContext, src: Path, options: dict[str, Any]) -> Path:
    work = ctx.workdir / "tmp"
    work.mkdir(parents=True, exist_ok=True)
    if isolated.call("needs_ocr", cwd=work, timeout_s=ctx.timeout_s, src=src):
        if not _ocr.available():
            raise EngineError("OCR_REQUIRED", "scanned PDF, but OCR is not installed")
        ctx.report(0.05, "Recognizing text")
        ocr_ctx = JobContext(ctx.job_id, ctx.workdir, max(ctx.timeout_s, OCR_TIMEOUT_S))
        src = _ocr.convert(ocr_ctx, src, work / f"{src.stem}_ocr.pdf", options.get("languages") or DEFAULT_LANGUAGES)
    revealed = work / f"{src.stem}_text.pdf"
    changed = isolated.call("reveal_ocr_text", cwd=work, timeout_s=ctx.timeout_s, src=src, dst=revealed)
    return revealed if changed else src


def prepare(ctx: JobContext, src: Path, options: dict[str, Any]) -> Path:
    """Text-ready input, computed once per job: a fallback engine must not repeat minutes of OCR."""
    cached = ctx.extra.get("word_source")
    if cached is None:
        try:
            cached = _prepare(ctx, src, options)
        except EngineError as e:
            cached = e
        ctx.extra["word_source"] = cached
    if isinstance(cached, EngineError):
        raise cached
    return cached


def _output(ctx: JobContext, src: Path) -> Path:
    dst = ctx.workdir / "out" / f"{src.stem}.docx"
    dst.parent.mkdir(parents=True, exist_ok=True)
    return dst


class Pdf2Docx:
    id = "pdf2docx"
    license = "GPL-3.0"

    def available(self) -> bool:
        return find_spec("pdf2docx") is not None

    def command(self, src: Path, dst: Path) -> list[str]:
        return [sys.executable, "-I", str(CLI), str(src), str(dst)]

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        source = prepare(ctx, inputs[0], options)
        dst = _output(ctx, inputs[0])
        ctx.report(0.6, "Building the document")
        # one BLAS thread: each one reserves address space, which counts against the memory limit
        env = {"OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1"}
        run_engine(self.command(source, dst), cwd=ctx.workdir, timeout_s=ctx.timeout_s, env=env)
        if not dst.exists():
            raise EngineError("ENGINE_FAILED", "pdf2docx produced no output")
        return [dst]


class LibreOfficePdfToDocx(LibreOfficeConvert):
    id = "libreoffice-pdf-to-docx"

    def command(self, src: Path, outdir: Path, profile: Path, target: str = "docx:MS Word 2007 XML") -> list[str]:
        cmd = super().command(src, outdir, profile, target)
        cmd.insert(cmd.index("--convert-to"), "--infilter=writer_pdf_import")
        return cmd

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        source = prepare(ctx, inputs[0], options)
        dst = _output(ctx, inputs[0])
        ctx.report(0.6, "Building the document (basic mode)")
        outdir = ctx.workdir / "tmp" / "lo"
        run_engine(
            self.command(source, outdir, locked_profile(ctx.workdir / "lo-profile")),
            cwd=ctx.workdir,
            timeout_s=ctx.timeout_s,
            mem_mb=1536,
        )
        produced = outdir / f"{source.stem}.docx"
        if not produced.exists():
            raise EngineError("ENGINE_FAILED", "LibreOffice produced no output")
        produced.replace(dst)
        return [dst]
