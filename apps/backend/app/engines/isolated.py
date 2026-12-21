"""Calls into pdf_cli.py: everything of ours that parses an uploaded PDF runs outside the API process."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from app.engines.base import EngineError, run_engine

CLI = Path(__file__).with_name("pdf_cli.py")


def call(name: str, *, cwd: Path, timeout_s: int, **args: Any) -> Any:
    """Raises EngineError with the code the function gave, or ENGINE_TIMEOUT / ENGINE_FAILED."""
    args = {k: str(v) if isinstance(v, Path) else v for k, v in args.items()}
    out = run_engine(
        [sys.executable, "-I", str(CLI)],
        cwd=cwd,
        timeout_s=timeout_s,
        mem_mb=1024,
        stdin=json.dumps({"call": name, "args": args}).encode(),
        capture=True,
    )
    reply = json.loads(out.stdout.splitlines()[-1])
    if "error" in reply:
        raise EngineError(reply["error"])
    return reply["result"]
