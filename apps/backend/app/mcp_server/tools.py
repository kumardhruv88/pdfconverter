"""MCP tool implementations as plain functions, so they're testable without the MCP SDK.

File access is confined to QUIRE_MCP_ROOT. Outputs are always written as new files and
never overwrite inputs. Heavy tools go through the Quire API job endpoints (same limits
and guardrails as the web app).
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from app.agent import FileFacts, plan
from app.guardrails import first_block, injection_guard, run_chain
from app.registry import load_registry
from app.workflow import Workflow, validate_workflow

EXT_TO_TYPE = {
    ".pdf": "pdf",
    ".docx": "docx",
    ".doc": "docx",
    ".odt": "docx",
    ".rtf": "docx",
    ".pptx": "pptx",
    ".ppt": "pptx",
    ".odp": "pptx",
    ".xlsx": "xlsx",
    ".xls": "xlsx",
    ".ods": "xlsx",
    ".csv": "xlsx",
    ".jpg": "image",
    ".jpeg": "image",
    ".png": "image",
    ".webp": "image",
}


class AccessDenied(ValueError):
    pass


def mcp_root() -> Path:
    return Path(os.environ.get("QUIRE_MCP_ROOT", "./data/mcp")).resolve()


def safe_path(user_path: str, root: Path | None = None) -> Path:
    """Resolve a client-supplied path and refuse anything outside the allowed root (incl. symlink escapes)."""
    root = (root or mcp_root()).resolve()
    candidate = Path(user_path)
    resolved = (candidate if candidate.is_absolute() else root / candidate).resolve()
    if resolved != root and root not in resolved.parents:
        raise AccessDenied(f"Path is outside the allowed folder: {user_path}")
    return resolved


def output_path(src: Path, suffix: str, ext: str) -> Path:
    """New, non-colliding output file next to the input."""
    base = src.with_name(f"{src.stem}_{suffix}{ext}")
    n = 2
    while base.exists():
        base = src.with_name(f"{src.stem}_{suffix}_{n}{ext}")
        n += 1
    return base


def list_tools() -> list[dict[str, Any]]:
    return [
        {
            "id": t.id,
            "name": t.name,
            "summary": t.summary,
            "accepts": list(t.accepts),
            "produces": t.produces,
            "options": t.options.get("properties", {}),
        }
        for t in load_registry().tools.values()
        if t.mcp_exposed
    ]


def facts_for(path: Path) -> FileFacts:
    kind = EXT_TO_TYPE.get(path.suffix.lower(), "unknown")
    if kind == "pdf":
        try:
            from app.agent.inspect import inspect_pdf

            return inspect_pdf(path)
        except ImportError:
            pass  # pikepdf not installed: fall back to size-only facts
    return FileFacts(type=kind, size_mb=round(path.stat().st_size / 1_048_576, 2))


def plan_workflow(goal: str, file_paths: list[str]) -> dict[str, Any]:
    files = [facts_for(safe_path(p)) for p in file_paths] or [FileFacts(type="pdf")]
    return plan(goal, files, load_registry()).to_dict()


def check_workflow(workflow: dict[str, Any], input_type: str = "pdf") -> dict[str, Any]:
    issues = validate_workflow(Workflow.from_dict(workflow), load_registry(), {input_type})
    return {"valid": not issues, "issues": [i.__dict__ for i in issues]}


def guard_text(text: str) -> dict[str, Any]:
    """Lets an MCP client pre-screen untrusted document text for prompt injection."""
    results = run_chain(text, [injection_guard()])
    block = first_block(results)
    return {"allowed": block is None, "score": results[-1].score, "families": results[-1].data.get("families", [])}
