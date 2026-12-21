"""Quire API: registry, jobs, workflow validation, agent planning, Smart Inbox rules."""

from __future__ import annotations

import asyncio
import hmac
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse
from pydantic import BaseModel, Field

from app import __version__
from app.agent import FileFacts, plan, suggest
from app.api.ai import router as ai_router
from app.api.jobs import janitor_loop
from app.api.jobs import router as jobs_router
from app.api.limits import RequestLimits
from app.api.scan import drop_expired
from app.api.scan import router as scan_router
from app.config import get_settings
from app.guardrails.base import decisions
from app.jobs.runner import server_ready
from app.registry import load_registry
from app.workflow import Workflow, validate_workflow

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    janitor = asyncio.create_task(janitor_loop(also=drop_expired))
    yield
    janitor.cancel()


app = FastAPI(
    title="Quire API",
    version=__version__,
    openapi_url="/api/v1/openapi.json",
    docs_url="/api/v1/docs",
    lifespan=lifespan,
)
app.add_middleware(RequestLimits)  # inside CORS, so that browsers can read its answers
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["*"],
    expose_headers=["X-Page-Number"],
)


def _error(status: int, code: str, message: str, **details: Any) -> HTTPException:
    return HTTPException(status_code=status, detail={"error": {"code": code, "message": message, "details": details}})


class FileFactsIn(BaseModel):
    type: str = "pdf"
    size_mb: float = 0
    pages: int = Field(0, ge=0, le=100_000)
    text_ratio: float = Field(1.0, ge=0, le=1)
    encrypted: bool = False
    has_forms: bool = False

    def to_facts(self) -> FileFacts:
        return FileFacts(**self.model_dump())


class PlanIn(BaseModel):
    goal: str = Field(min_length=1, max_length=1000)
    files: list[FileFactsIn] = Field(default_factory=lambda: [FileFactsIn()], max_length=20)


class WorkflowIn(BaseModel):
    workflow: dict[str, Any]
    input_types: list[str] = ["pdf"]


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok", "version": __version__}


@app.get("/metrics", include_in_schema=False)
def metrics(request: Request) -> PlainTextResponse:
    """Guard decisions as Prometheus counters. Off unless QUIRE_METRICS_TOKEN is set."""
    expected = f"Bearer {settings.metrics_token}"
    given = request.headers.get("Authorization", "")
    if not settings.metrics_token or not hmac.compare_digest(given.encode(), expected.encode()):
        raise _error(404, "NOT_FOUND", "Not found")
    lines = ["# TYPE quire_guard_decisions_total counter"]
    for (guard, decision), n in sorted(decisions().items()):
        lines.append(f'quire_guard_decisions_total{{guard="{guard}",decision="{decision}"}} {n}')
    return PlainTextResponse("\n".join(lines) + "\n")


@app.get("/api/v1/tools")
def list_tools() -> list[dict[str, Any]]:
    reg = load_registry()
    return [
        {
            "id": t.id,
            "name": t.name,
            "category": t.category,
            "runtime": t.runtime,
            "accepts": t.accepts,
            "produces": t.produces,
            "summary": t.summary,
            "phase": t.phase,
            "available": t.runtime == "client" or server_ready(t.id, settings.allow_copyleft),
        }
        for t in reg.tools.values()
    ]


@app.get("/api/v1/tools/{tool_id}")
def get_tool(tool_id: str) -> dict[str, Any]:
    tool = load_registry().get(tool_id)
    if tool is None:
        raise _error(404, "NOT_FOUND", f"Unknown tool '{tool_id}'")
    return {"id": tool.id, "name": tool.name, "summary": tool.summary, "options": tool.options}


@app.post("/api/v1/workflows/validate")
def validate(body: WorkflowIn) -> dict[str, Any]:
    try:
        wf = Workflow.from_dict(body.workflow)
    except (KeyError, TypeError, ValueError, AttributeError) as e:
        raise _error(422, "VALIDATION_ERROR", "Malformed workflow") from e
    issues = validate_workflow(wf, load_registry(), set(body.input_types))
    return {"valid": not issues, "issues": [i.__dict__ for i in issues]}


@app.post("/api/v1/agent/plan")
def agent_plan(body: PlanIn) -> dict[str, Any]:
    llm = None
    if settings.llm_enabled:
        from app.llm import OllamaClient

        llm = OllamaClient(settings.llm_base_url, settings.llm_model, settings.embed_model)
    return plan(body.goal, [f.to_facts() for f in body.files], load_registry(), llm).to_dict()


@app.post("/api/v1/inspect/suggest")
def inspect_suggest(body: FileFactsIn) -> dict[str, Any]:
    """Smart Inbox: facts (from client-side pdf.js inspection) -> suggested tools."""
    facts = body.to_facts()
    return {**facts.to_dict(), "suggestions": suggest(facts)}


@app.exception_handler(HTTPException)
async def http_error(_: Request, exc: HTTPException) -> JSONResponse:
    """Return the documented error shape {"error": {code, message, details}} (docs/06)."""
    body = (
        exc.detail
        if isinstance(exc.detail, dict) and "error" in exc.detail
        else {"error": {"code": "HTTP_ERROR", "message": str(exc.detail), "details": {}}}
    )
    return JSONResponse(body, status_code=exc.status_code, headers=exc.headers)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    fields = [".".join(str(p) for p in e["loc"]) for e in exc.errors()]
    return JSONResponse(
        {"error": {"code": "VALIDATION_ERROR", "message": "Invalid request", "details": {"fields": fields}}},
        status_code=422,
    )


app.include_router(jobs_router)
app.include_router(ai_router)
app.include_router(scan_router)
