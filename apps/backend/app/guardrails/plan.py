"""Plan guards: run on every workflow the agent (or an MCP client) proposes, before the user sees it."""

from __future__ import annotations

from app.guardrails.base import GuardResult
from app.registry import Registry
from app.workflow import MAX_STEPS, PROMPT, Workflow, validate_workflow

DESTRUCTIVE = {"redact", "protect", "unlock"}


def guard_plan(
    wf: Workflow,
    registry: Registry,
    input_types: set[str],
    pages: int = 0,
    page_budget: int = 2000,
) -> list[GuardResult]:
    results: list[GuardResult] = []

    # allow-list: only registry tools marked agentCallable
    for i, step in enumerate(wf.steps):
        tool = registry.get(step.tool)
        if tool is None or not tool.agent_callable:
            results.append(GuardResult.block("allowlist", f"Step {i + 1}: '{step.tool}' is not available to the agent"))

    # secrets: the model may never fill passwords/certificates; they must be prompted from the user
    for i, step in enumerate(wf.steps):
        tool = registry.get(step.tool)
        if tool is None:
            continue
        for key in tool.secret_fields:
            if key in step.options and step.options[key] != PROMPT:
                results.append(
                    GuardResult.block("secret", f"Step {i + 1}: '{key}' must be entered by you, not by the agent")
                )
            if key in step.options or key in tool.options.get("required", []):
                step.options[key] = PROMPT  # always asked from the user at run time

    # budget: steps x pages
    if len(wf.steps) > MAX_STEPS:
        results.append(GuardResult.block("budget", f"Plans are limited to {MAX_STEPS} steps"))
    if pages and pages * len(wf.steps) > page_budget:
        results.append(GuardResult.block("budget", "This plan would process too many pages"))

    # repeated destructive steps are almost always a planning error
    seen: set[str] = set()
    for step in wf.steps:
        if step.tool in DESTRUCTIVE and step.tool in seen:
            results.append(GuardResult.block("repeat", f"'{step.tool}' appears more than once"))
        seen.add(step.tool)

    # type chain and option schemas
    for issue in validate_workflow(wf, registry, input_types):
        results.append(GuardResult.block("type_chain", issue.message, step=issue.step, code=issue.code))

    if not any(not r.allowed for r in results):
        results.append(GuardResult.ok("plan"))
    return results
