"""Engine adapters. Each tool maps to an ordered list of engines; the first licensed and
installed one runs, the rest are fallbacks (ADR-0002)."""

from app.engines.base import Engine, EngineError, JobContext, pick, run_engine
from app.engines.ghostscript import GhostscriptCompress

TOOL_ENGINES: dict[str, list[Engine]] = {
    "compress": [GhostscriptCompress()],
    # Phase 1+: "repair": [QpdfRepair(), GhostscriptRepair()], "word-to-pdf": [UnoserverConvert()], …
}

__all__ = ["TOOL_ENGINES", "Engine", "GhostscriptCompress", "EngineError", "JobContext", "pick", "run_engine"]
