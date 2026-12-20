"""Ghostscript compression (AGPL-3.0, run as a separate process). Used by `compress`."""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any

from app.engines.base import EngineError, JobContext, run_engine

PRESETS = {"extreme": "/screen", "recommended": "/ebook", "low": "/printer"}


class GhostscriptCompress:
    id = "ghostscript-compress"
    license = "AGPL-3.0"

    def binary(self) -> str | None:
        return shutil.which("gs") or shutil.which("gswin64c")

    def available(self) -> bool:
        return self.binary() is not None

    def command(self, src: Path, dst: Path, level: str) -> list[str]:
        if level not in PRESETS:
            raise EngineError("VALIDATION_ERROR", f"unknown level {level}")
        return [
            self.binary() or "gs",
            "-dSAFER",
            "-dBATCH",
            "-dNOPAUSE",
            "-dQUIET",
            "-sDEVICE=pdfwrite",
            "-dCompatibilityLevel=1.7",
            f"-dPDFSETTINGS={PRESETS[level]}",
            "-dDetectDuplicateImages=true",
            "-dCompressFonts=true",
            f"-sOutputFile={dst}",
            str(src),
        ]

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        outputs = []
        for i, src in enumerate(inputs):
            dst = ctx.workdir / "out" / f"{src.stem}_compressed.pdf"
            dst.parent.mkdir(parents=True, exist_ok=True)
            run_engine(
                self.command(src, dst, options.get("level", "recommended")), cwd=ctx.workdir, timeout_s=ctx.timeout_s
            )
            # never hand back a bigger file than we received
            if dst.stat().st_size >= src.stat().st_size:
                shutil.copyfile(src, dst)
            outputs.append(dst)
            ctx.report((i + 1) / len(inputs), "compress")
        return outputs
