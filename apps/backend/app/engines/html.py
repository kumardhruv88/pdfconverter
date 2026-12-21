"""HTML to PDF with WeasyPrint (BSD-3), in its own process. See html_cli.py for the SSRF guard."""

from __future__ import annotations

import json
import sys
from importlib.util import find_spec
from pathlib import Path
from typing import Any

from app.engines.base import EngineError, JobContext, run_engine
from app.engines.html_cli import FORBIDDEN, UNREACHABLE

CLI = Path(__file__).with_name("html_cli.py")
EXIT_CODES = {FORBIDDEN: "URL_FORBIDDEN", UNREACHABLE: "URL_UNREACHABLE"}


class WeasyPrintHtml:
    id = "weasyprint"
    license = "BSD-3-Clause"

    def available(self) -> bool:
        return find_spec("weasyprint") is not None

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        src = inputs[0]
        dst = ctx.workdir / "out" / f"{src.stem}.pdf"
        dst.parent.mkdir(parents=True, exist_ok=True)
        job = {
            "dst": str(dst),
            "pageSize": {"a4": "A4", "letter": "letter"}[options.get("pageSize", "a4")],
            "landscape": bool(options.get("landscape", False)),
            "media": options.get("media", "print"),
            # `source_url` jobs arrive as a small file that holds the address (app/api/jobs.py)
            **({"url": src.read_text(encoding="utf-8")} if src.suffix == ".url" else {"src": str(src)}),
        }
        spec = ctx.workdir / "html.json"
        spec.write_text(json.dumps(job), encoding="utf-8")
        ctx.report(0.2, "Loading the page")
        run_engine(
            [sys.executable, "-I", str(CLI), str(spec)],
            cwd=ctx.workdir,
            timeout_s=max(ctx.timeout_s, 90),
            env={"XDG_CACHE_HOME": str(ctx.workdir)},
            exit_codes=EXIT_CODES,
        )
        if not dst.exists():
            raise EngineError("ENGINE_FAILED", "WeasyPrint produced no output")
        return [dst]
