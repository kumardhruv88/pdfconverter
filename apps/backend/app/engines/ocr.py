"""OCR with OCRmyPDF (MPL-2.0) and Tesseract (Apache-2.0), run as a subprocess."""

from __future__ import annotations

import functools
import shutil
import subprocess
import sys
from importlib.util import find_spec
from pathlib import Path
from typing import Any

from app.engines.base import EngineError, JobContext, run_engine

DEFAULT_LANGUAGES = ["eng"]
# https://ocrmypdf.readthedocs.io/en/latest/advanced.html#return-code-policy
EXIT_CODES = {3: "ENGINE_UNAVAILABLE", 8: "PDF_ENCRYPTED"}


@functools.lru_cache(maxsize=1)
def installed_languages() -> frozenset[str]:
    binary = shutil.which("tesseract")
    if not binary:
        return frozenset()
    try:
        out = subprocess.run([binary, "--list-langs"], capture_output=True, text=True, timeout=15, check=False)  # noqa: S603
    except (OSError, subprocess.TimeoutExpired):
        return frozenset()
    lines = (out.stdout or out.stderr).splitlines()[1:]  # the first line is a heading
    return frozenset(x.strip() for x in lines if x.strip()) - {"osd"}


class OcrMyPdf:
    id = "ocrmypdf"
    license = "MPL-2.0"

    def available(self) -> bool:
        return find_spec("ocrmypdf") is not None and shutil.which("tesseract") is not None

    def command(self, src: Path, dst: Path, languages: list[str], force: bool, straighten: bool = True) -> list[str]:
        return [
            sys.executable,
            "-I",  # isolated: never import from the job folder
            "-m",
            "ocrmypdf",
            "--force-ocr" if force else "--skip-text",
            *(["--rotate-pages", "--deskew"] if straighten else []),
            "--output-type",
            "pdf",  # keep the original PDF; no PDF/A round trip through Ghostscript
            "--jobs",
            "1",  # small servers: one page at a time keeps memory flat
            "--quiet",
            "-l",
            "+".join(languages),
            str(src),
            str(dst),
        ]

    def convert(
        self,
        ctx: JobContext,
        src: Path,
        dst: Path,
        languages: list[str],
        force: bool = False,
        straighten: bool = True,
    ) -> Path:
        languages = list(dict.fromkeys(languages)) or DEFAULT_LANGUAGES
        missing = set(languages) - installed_languages()
        if missing:
            raise EngineError("LANGUAGE_UNAVAILABLE", f"OCR languages not installed: {sorted(missing)}")
        dst.parent.mkdir(parents=True, exist_ok=True)
        run_engine(
            self.command(src, dst, languages, force, straighten),
            cwd=ctx.workdir,
            timeout_s=ctx.timeout_s,
            env={"OMP_THREAD_LIMIT": "1"},
            exit_codes=EXIT_CODES,
        )
        if not dst.exists():
            raise EngineError("ENGINE_FAILED", "OCRmyPDF produced no output")
        return dst

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        outputs = []
        for i, src in enumerate(inputs):
            ctx.report(i / len(inputs), "Recognizing text")
            dst = ctx.workdir / "out" / f"{src.stem}_ocr.pdf"
            languages = options.get("languages") or DEFAULT_LANGUAGES
            outputs.append(self.convert(ctx, src, dst, languages, bool(options.get("force", False))))
        return outputs
