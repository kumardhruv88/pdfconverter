"""Office → PDF with LibreOffice headless (MPL-2.0). One isolated profile per job.

unoserver (warm process) replaces per-job soffice once we run dedicated workers.
"""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any

from app.engines.base import EngineError, JobContext, run_engine


class LibreOfficeConvert:
    id = "libreoffice-convert"
    license = "MPL-2.0"

    def binary(self) -> str | None:
        return shutil.which("soffice") or shutil.which("libreoffice")

    def available(self) -> bool:
        return self.binary() is not None

    def command(self, src: Path, outdir: Path, profile: Path) -> list[str]:
        return [
            self.binary() or "soffice",
            f"-env:UserInstallation={profile.resolve().as_uri()}",
            "--headless",
            "--norestore",
            "--nolockcheck",
            "--nodefault",
            "--nologo",
            "--convert-to",
            "pdf",
            "--outdir",
            str(outdir),
            str(src),
        ]

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        outdir = ctx.workdir / "out"
        outdir.mkdir(parents=True, exist_ok=True)
        outputs = []
        for i, src in enumerate(inputs):
            run_engine(
                self.command(src, outdir, ctx.workdir / "lo-profile"),
                cwd=ctx.workdir,
                timeout_s=ctx.timeout_s,
                mem_mb=1536,
            )
            produced = outdir / f"{src.stem}.pdf"
            if not produced.exists():
                raise EngineError("ENGINE_FAILED", "LibreOffice produced no output")
            outputs.append(produced)
            ctx.report((i + 1) / len(inputs), "convert")
        return outputs
