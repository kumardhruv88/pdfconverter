"""Who is asking, and how much may they send. Runs before a request body is read (docs/08 §2)."""

from __future__ import annotations

import shutil
from collections.abc import Awaitable, Callable, MutableMapping
from typing import Any

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

from app.config import get_settings

MB = 1_048_576
MAX_JSON_BYTES = 8 * MB  # the largest: the text of a whole document for the chat
MAX_UPLOADS = 4  # uploads being received at the same time: each may put max_job_mb on the disk

Message = MutableMapping[str, Any]


def client_ip(request: Request) -> str:
    """Never the first X-Forwarded-For entry: that one is whatever the client sent."""
    header = get_settings().client_ip_header
    if header and (value := request.headers.get(header)):
        return value.strip()
    if forwarded := request.headers.get("x-forwarded-for"):
        return forwarded.rsplit(",", 1)[-1].strip()  # added by the proxy in front of us
    return request.client.host if request.client else "unknown"


def _error(status: int, code: str, headers: dict[str, str] | None = None) -> HTTPException:
    return HTTPException(status, {"error": {"code": code, "message": code, "details": {}}}, headers=headers)


class RequestLimits:
    """ASGI middleware. The body size counts what arrives, not only what Content-Length promises."""

    def __init__(self, app: Any) -> None:
        self.app = app
        self.uploads = 0

    async def __call__(self, scope: Message, receive: Callable[[], Awaitable[Message]], send: Any) -> None:
        if scope["type"] != "http" or scope["method"] not in ("POST", "PUT", "PATCH", "DELETE"):
            return await self.app(scope, receive, send)
        from app.api.jobs import state

        request = Request(scope)
        is_job = request.url.path.rstrip("/") == "/api/v1/jobs"
        settings = state().settings
        limit = (settings.max_job_mb + 2) * MB if is_job else MAX_JSON_BYTES
        try:
            if is_job:
                self._admit(request)
            length = request.headers.get("content-length", "0")
            if not length.isdigit() or int(length) > limit:
                raise _error(413, "FILE_TOO_LARGE")
        except HTTPException as e:
            return await JSONResponse(e.detail, e.status_code, headers=e.headers)(scope, receive, send)

        received = 0

        async def counted() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                raise _error(413, "FILE_TOO_LARGE")  # answered by the app's error handler
            return message

        self.uploads += is_job
        try:
            await self.app(scope, counted, send)
        finally:
            self.uploads -= is_job

    def _admit(self, request: Request) -> None:
        from app.api.jobs import state

        st = state()
        allowed, remaining, reset = st.limiter.hit(client_ip(request))
        if not allowed:
            raise _error(429, "RATE_LIMITED", {"Retry-After": str(reset)})
        free = shutil.disk_usage(st.files.root).free
        if (
            st.store.active_count() >= st.settings.max_active_jobs
            or self.uploads >= MAX_UPLOADS
            or free < 2 * st.settings.max_job_mb * MB
        ):
            raise _error(503, "QUEUE_FULL", {"Retry-After": "30"})
        request.state.rate_limit_remaining = remaining
