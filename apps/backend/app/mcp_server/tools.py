"""MCP tool implementations as plain functions, so they're testable without the MCP SDK.

File access is confined to QUIRE_MCP_ROOT. Outputs are always written as new files and
never overwrite inputs. Heavy tools go through the Quire API job endpoints (same limits
and guardrails as the web app).
"""

from __future__ import annotations

import hmac
import json
import os
import sys
import tempfile
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

from app.agent import FileFacts, plan
from app.config import get_settings
from app.engines.base import run_engine
from app.guardrails import first_block, injection_guard, run_chain
from app.guardrails.injection import score as injection_score
from app.jobs.runner import server_ready
from app.rag.chunking import chunk_pages
from app.rag.store import MemoryStore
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
            # browser-only tools can be planned but not run from here
            "runnable": server_ready(t.id, get_settings().allow_copyleft),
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


def read_pages(path: Path) -> list[str]:
    """Text per page, extracted in a separate process with limits."""
    cli = Path(__file__).parents[1] / "engines" / "text_cli.py"
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "pages.json"
        run_engine([sys.executable, "-I", str(cli), str(path), str(out)], cwd=Path(tmp), timeout_s=120)
        return list(json.loads(out.read_text(encoding="utf-8")))


def search_pdf(file_path: str, query: str, limit: int = 5) -> dict[str, Any]:
    pages = read_pages(safe_path(file_path))
    if not any(p.strip() for p in pages):
        return {"error": "This PDF has no text. Run the 'ocr' tool on it first."}
    chunks = chunk_pages(pages)
    store = MemoryStore()
    store.add("doc", chunks, [[] for _ in chunks])
    return {
        "pages": len(pages),
        "passages": [
            {
                "page": h.chunk.page_start,
                "text": h.chunk.content,
                "contains_instructions": injection_score(h.chunk.content)[0] >= 0.6,
            }
            for h in store.text_search("doc", query, max(1, min(limit, 20)))
        ],
    }


def error_message(body: Any) -> str:
    """The API's documented error shape -> one line (docs/06)."""
    error = body.get("error") if isinstance(body, dict) else None
    if isinstance(error, dict):
        return f"{error.get('code', 'ERROR')}: {error.get('message', '')}"
    return str(error or body)


ASGIApp = Callable[[dict[str, Any], Any, Any], Awaitable[None]]


def require_token(app: ASGIApp, token: str) -> ASGIApp:
    """ASGI middleware: every HTTP request needs `Authorization: Bearer <token>`."""
    expected = f"Bearer {token}".encode()

    async def guarded(scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] == "http":
            given = dict(scope["headers"]).get(b"authorization", b"")
            if not hmac.compare_digest(given, expected):
                await send(
                    {"type": "http.response.start", "status": 401, "headers": [(b"www-authenticate", b"Bearer")]}
                )
                await send({"type": "http.response.body", "body": b"Unauthorized"})
                return
        elif scope["type"] != "lifespan":
            return  # no websockets here
        await app(scope, receive, send)

    return guarded
