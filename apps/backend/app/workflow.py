"""Workflow model and validator.

A workflow is an ordered list of tool steps. The same structure is produced by the
workflow builder UI, the Quire Agent and MCP's ``plan_workflow``. Validation is pure
and dependency-free so it can run anywhere (API, worker, tests).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from app.registry import Registry

PROMPT = "$prompt"  # value supplied by the user at run time, never stored
MAX_STEPS = 8


@dataclass
class Step:
    tool: str
    options: dict[str, Any] = field(default_factory=dict)
    reason: str = ""  # agent's one-line rationale, shown in the plan card


@dataclass
class Workflow:
    name: str
    steps: list[Step]

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Workflow:
        steps = [
            Step(tool=str(s["tool"]), options=dict(s.get("options") or {}), reason=str(s.get("reason", "")))
            for s in data.get("steps", [])
        ]
        return cls(name=str(data.get("name", "Untitled workflow")), steps=steps)

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "steps": [{"tool": s.tool, "options": s.options, "reason": s.reason} for s in self.steps],
        }


@dataclass(frozen=True)
class Issue:
    step: int | None  # None = whole workflow
    code: str
    message: str


_JSON_TYPES: dict[str, tuple[type, ...]] = {
    "string": (str,),
    "integer": (int,),
    "number": (int, float),
    "boolean": (bool,),
    "array": (list,),
    "object": (dict,),
}


def _check_value(name: str, value: Any, schema: dict[str, Any]) -> str | None:
    """Minimal JSON-Schema subset used by the registry. Returns an error message or None."""
    if value == PROMPT:
        return None
    if "enum" in schema and value not in schema["enum"]:
        return f"{name} must be one of {schema['enum']}"
    expected = schema.get("type")
    if expected:
        types = _JSON_TYPES[expected]
        # bool is a subclass of int in Python; don't accept True for an integer field
        if not isinstance(value, types) or (expected in ("integer", "number") and isinstance(value, bool)):
            return f"{name} must be of type {expected}"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            return f"{name} must be >= {schema['minimum']}"
        if "maximum" in schema and value > schema["maximum"]:
            return f"{name} must be <= {schema['maximum']}"
    if isinstance(value, str):
        if "maxLength" in schema and len(value) > schema["maxLength"]:
            return f"{name} is too long"
        if "minLength" in schema and len(value) < schema["minLength"]:
            return f"{name} is too short"
        if "pattern" in schema and not re.fullmatch(schema["pattern"], value):
            return f"{name} has an invalid format"
    if isinstance(value, list):
        if "maxItems" in schema and len(value) > schema["maxItems"]:
            return f"{name} has too many items"
        item_schema = schema.get("items")
        if item_schema:
            for i, item in enumerate(value):
                err = _check_value(f"{name}[{i}]", item, item_schema)
                if err:
                    return err
    return None


def validate_options(options: dict[str, Any], schema: dict[str, Any]) -> list[str]:
    props: dict[str, Any] = schema.get("properties", {})
    errors: list[str] = []
    if schema.get("additionalProperties") is False:
        errors += [f"unknown option '{k}'" for k in options if k not in props]
    errors += [f"missing required option '{k}'" for k in schema.get("required", []) if k not in options]
    for k, v in options.items():
        if k in props:
            err = _check_value(k, v, props[k])
            if err:
                errors.append(err)
    return errors


def validate_workflow(wf: Workflow, registry: Registry, input_types: set[str]) -> list[Issue]:
    """Checks tool existence, option schemas and that each step's output feeds the next."""
    issues: list[Issue] = []
    if not wf.steps:
        return [Issue(None, "EMPTY", "Workflow has no steps")]
    if len(wf.steps) > MAX_STEPS:
        issues.append(Issue(None, "TOO_MANY_STEPS", f"At most {MAX_STEPS} steps are allowed"))

    current = set(input_types)
    for i, step in enumerate(wf.steps):
        tool = registry.get(step.tool)
        if tool is None:
            issues.append(Issue(i, "UNKNOWN_TOOL", f"Unknown tool '{step.tool}'"))
            current = set()
            continue
        if current and not current & set(tool.accepts):
            issues.append(
                Issue(i, "TYPE_MISMATCH", f"'{tool.id}' accepts {list(tool.accepts)} but receives {sorted(current)}")
            )
        for err in validate_options(step.options, tool.options):
            issues.append(Issue(i, "BAD_OPTION", f"{tool.id}: {err}"))
        current = {tool.produces}
    return issues
