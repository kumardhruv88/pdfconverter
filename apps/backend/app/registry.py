"""Loads packages/tool-registry/tools.json, the single source of truth for tools."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any


def registry_path(module: Path = Path(__file__)) -> Path:
    """QUIRE_REGISTRY_PATH, else the monorepo copy. Search upwards: in the image we sit at /app/app."""
    if env := os.environ.get("QUIRE_REGISTRY_PATH"):
        return Path(env)
    for parent in module.resolve().parents:
        candidate = parent / "packages" / "tool-registry" / "tools.json"
        if candidate.is_file():
            return candidate
    raise FileNotFoundError("tools.json not found: set QUIRE_REGISTRY_PATH")


@dataclass(frozen=True)
class Tool:
    id: str
    name: str
    category: str
    runtime: str
    queue: str | None
    accepts: tuple[str, ...]
    produces: str
    multi_file: str
    phase: int
    agent_callable: bool
    mcp_exposed: bool
    summary: str
    keywords: tuple[str, ...]
    options: dict[str, Any] = field(hash=False, compare=False)

    @property
    def secret_fields(self) -> set[str]:
        props = self.options.get("properties", {})
        return {k for k, v in props.items() if v.get("x-secret")}


@dataclass(frozen=True)
class Registry:
    tools: dict[str, Tool]
    types: dict[str, list[str]]

    def get(self, tool_id: str) -> Tool | None:
        return self.tools.get(tool_id)

    def types_for_mime(self, mime: str) -> set[str]:
        return {t for t, mimes in self.types.items() if mime in mimes}

    def catalog_for_agent(self) -> list[dict[str, Any]]:
        """Compact catalog given to the LLM planner. Only agent-callable tools."""
        return [
            {
                "id": t.id,
                "purpose": t.summary,
                "accepts": list(t.accepts),
                "produces": t.produces,
                "options": t.options.get("properties", {}),
            }
            for t in self.tools.values()
            if t.agent_callable
        ]


def _parse(raw: dict[str, Any]) -> Registry:
    tools = {
        t["id"]: Tool(
            id=t["id"],
            name=t["name"],
            category=t["category"],
            runtime=t["runtime"],
            queue=t.get("queue"),
            accepts=tuple(t["accepts"]),
            produces=t["produces"],
            multi_file=t["multiFile"],
            phase=t["phase"],
            agent_callable=t["agentCallable"],
            mcp_exposed=t["mcpExposed"],
            summary=t["summary"],
            keywords=tuple(t["keywords"]),
            options=t["options"],
        )
        for t in raw["tools"]
    }
    return Registry(tools=tools, types=raw["types"])


@lru_cache
def load_registry(path: str | None = None) -> Registry:
    p = Path(path) if path else registry_path()
    return _parse(json.loads(p.read_text(encoding="utf-8")))
