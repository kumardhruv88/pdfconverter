"""AI on the page text that the browser extracted. The PDF itself is never uploaded for this.

Only available when the operator runs a local model (QUIRE_LLM_MODEL). Without one, the web app
summarizes and searches in the browser and does not call these routes. Chat sessions live in memory:
they are gone after the TTL, on delete, and when the server restarts.
"""

from __future__ import annotations

import secrets
import threading
import time
from dataclasses import dataclass, field
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Header, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator

from app.api.jobs import err
from app.api.limits import client_ip
from app.api.ratelimit import RateLimiter
from app.config import get_settings
from app.guardrails import first_block, injection_guard, length_guard, run_chain
from app.llm import LLMClient, LLMError, OllamaClient
from app.rag.answer import answer
from app.rag.chunking import chunk_pages
from app.rag.store import MemoryStore
from app.rag.summarize import TooLong, summarize

router = APIRouter(prefix="/api/v1/ai", tags=["ai"])

MAX_PAGES = 500
MAX_CHARS = 1_500_000
MAX_SESSIONS = 20
EMBED_BATCH = 32


class PagesIn(BaseModel):
    pages: list[str] = Field(min_length=1, max_length=MAX_PAGES, description="Text of each page, in order")

    @field_validator("pages")
    @classmethod
    def not_too_long(cls, pages: list[str]) -> list[str]:
        if sum(map(len, pages)) > MAX_CHARS:
            raise ValueError("too much text")
        return pages


class SummarizeIn(PagesIn):
    length: Literal["short", "medium", "detailed"] = "medium"


class QuestionIn(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


@dataclass
class Session:
    token: str
    expires: float
    store: MemoryStore = field(default_factory=MemoryStore)


_sessions: dict[str, Session] = {}
_lock = threading.Lock()
_limiter: RateLimiter | None = None


def reset() -> None:
    global _limiter
    _sessions.clear()
    _limiter = None


def get_llm() -> LLMClient | None:
    s = get_settings()
    return OllamaClient(s.llm_base_url, s.llm_model, s.embed_model) if s.llm_enabled else None


def _start(request: Request) -> LLMClient:
    global _limiter
    llm = get_llm()
    if llm is None:
        raise err(503, "ENGINE_UNAVAILABLE", "no AI model is configured on this server")
    with _lock:
        _limiter = _limiter or RateLimiter(get_settings().rate_limit_per_minute)
    allowed, _, reset_in = _limiter.hit(client_ip(request))
    if not allowed:
        raise err(429, "RATE_LIMITED", headers={"Retry-After": str(reset_in)})
    return llm


def _require_text(pages: list[str]) -> None:
    if not any(p.strip() for p in pages):
        raise err(422, "NO_TEXT", "no text in this document")


def _drop_expired() -> None:
    now = time.monotonic()
    for key in [k for k, s in _sessions.items() if s.expires < now]:
        _sessions.pop(key, None)


def _session(session_id: str, token: str | None) -> Session:
    with _lock:
        _drop_expired()
        found = _sessions.get(session_id)
    if found is None or not secrets.compare_digest(found.token.encode(), (token or "").encode()):
        raise err(404, "NOT_FOUND", "unknown or expired session")
    return found


@router.get("/status")
def status() -> dict[str, bool]:
    return {"llm": get_settings().llm_enabled}


@router.post("/summarize")
def summarize_text(body: SummarizeIn, request: Request) -> dict[str, Any]:
    llm = _start(request)
    _require_text(body.pages)
    try:
        lines = summarize(body.pages, llm, body.length)
    except TooLong:
        raise err(422, "TOO_MANY_PAGES", "too much text to summarize") from None
    except LLMError:
        raise err(503, "ENGINE_UNAVAILABLE", "the AI model did not respond") from None
    if not lines:
        raise err(422, "GUARDRAIL_BLOCKED", "the summary was not supported by the document")
    return {"lines": lines}


@router.post("/sessions", status_code=201)
def create_session(body: PagesIn, request: Request) -> dict[str, Any]:
    llm = _start(request)
    _require_text(body.pages)
    chunks = chunk_pages(body.pages)
    session = Session(secrets.token_urlsafe(24), time.monotonic() + get_settings().rag_session_ttl_hours * 3600)
    try:
        for i in range(0, len(chunks), EMBED_BATCH):
            batch = chunks[i : i + EMBED_BATCH]
            session.store.add("doc", batch, llm.embed([c.contextualized for c in batch]))
    except LLMError:
        raise err(503, "ENGINE_UNAVAILABLE", "the AI model did not respond") from None
    session_id = secrets.token_urlsafe(12)
    with _lock:
        _drop_expired()
        if len(_sessions) >= MAX_SESSIONS:
            raise err(503, "QUEUE_FULL", headers={"Retry-After": "300"})
        _sessions[session_id] = session
    return {"session_id": session_id, "session_token": session.token}


@router.post("/sessions/{session_id}/ask")
def ask(
    session_id: str, body: QuestionIn, request: Request, x_session_token: Annotated[str | None, Header()] = None
) -> dict[str, Any]:
    session = _session(session_id, x_session_token)
    llm = _start(request)
    blocked = first_block(run_chain(body.question, [length_guard(2000), injection_guard()]))
    if blocked:
        raise err(422, "GUARDRAIL_BLOCKED", blocked.reason)
    try:
        result = answer(session.store, llm, "doc", body.question, mask_pii=get_settings().guard_mask_pii_in_answers)
    except LLMError:
        raise err(503, "ENGINE_UNAVAILABLE", "the AI model did not respond") from None
    return {
        "text": result.text,
        "found": not result.refused,
        "pages": result.citations,
        "sources": [{"page": h.chunk.page_start, "text": h.chunk.content} for h in result.sources[:4]],
        "notes": result.notes,
    }


@router.delete("/sessions/{session_id}")
def delete_session(session_id: str, x_session_token: Annotated[str | None, Header()] = None) -> Response:
    _session(session_id, x_session_token)
    with _lock:
        _sessions.pop(session_id, None)
    return Response(status_code=204)
