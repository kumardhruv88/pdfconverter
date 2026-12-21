"""Phone to desktop relay for Scan to PDF. Memory only, and the server can't read the pictures.

The desktop makes a session and shows a QR code. The code carries an encryption key in the URL
fragment, which browsers never send, so what passes through here is ciphertext. Two tokens: the
phone's can only add pages, the desktop's can only collect them.
"""

from __future__ import annotations

import asyncio
import secrets
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Annotated, Any

from fastapi import APIRouter, Header, Query, Request
from fastapi.responses import Response

from app.api.jobs import err
from app.api.limits import client_ip
from app.api.ratelimit import RateLimiter

router = APIRouter(prefix="/api/v1/scan", tags=["scan"])

TTL_S = 600
MAX_SESSIONS = 50
MAX_SESSIONS_PER_IP = 5
MAX_PAGES = 50  # per session, collected ones included
MAX_PAGE_BYTES = 6 * 1_048_576
MAX_TOTAL_BYTES = 48 * 1_048_576  # everything waiting, all sessions: the free server has 512 MB
WAIT_S = 20.0


@dataclass
class Relay:
    add_token: str
    read_token: str
    expires: float
    owner: str = ""  # hash of the address that made it
    receiving: int = 0  # bytes of a page that is still arriving
    count: int = 0
    pages: dict[int, bytes] = field(default_factory=dict)
    changed: asyncio.Event = field(default_factory=asyncio.Event)


_relays: dict[str, Relay] = {}
_limiter = RateLimiter(10)


def reset() -> None:
    global _limiter
    _relays.clear()
    _limiter = RateLimiter(10)


def drop_expired() -> None:
    now = time.monotonic()
    for key in [k for k, r in _relays.items() if r.expires < now]:
        del _relays[key]


def _find(session_id: str, token: str | None, which: Callable[[Relay], str]) -> Relay:
    drop_expired()
    relay = _relays.get(session_id)
    if relay is None or not secrets.compare_digest(which(relay).encode(), (token or "").encode()):
        raise err(404, "NOT_FOUND", "unknown or expired session")
    return relay


@router.post("/sessions", status_code=201)
async def create(request: Request) -> dict[str, Any]:
    ip = client_ip(request)
    allowed, _, wait = _limiter.hit(ip)
    if not allowed:
        raise err(429, "RATE_LIMITED", headers={"Retry-After": str(wait)})
    drop_expired()
    owner = _limiter.key(ip)
    if len(_relays) >= MAX_SESSIONS or sum(r.owner == owner for r in _relays.values()) >= MAX_SESSIONS_PER_IP:
        raise err(503, "QUEUE_FULL", headers={"Retry-After": "60"})
    session_id = secrets.token_urlsafe(9)
    relay = Relay(secrets.token_urlsafe(16), secrets.token_urlsafe(16), time.monotonic() + TTL_S, owner)
    _relays[session_id] = relay
    return {"id": session_id, "add_token": relay.add_token, "read_token": relay.read_token, "expires_in": TTL_S}


@router.post("/sessions/{session_id}/pages", status_code=201)
async def add_page(
    session_id: str, request: Request, x_scan_token: Annotated[str | None, Header()] = None
) -> dict[str, int]:
    relay = _find(session_id, x_scan_token, lambda r: r.add_token)
    if relay.count >= MAX_PAGES:
        raise err(422, "TOO_MANY_PAGES", limit=MAX_PAGES)
    if relay.receiving:  # the phone sends one after the other
        raise err(503, "QUEUE_FULL", headers={"Retry-After": "5"})
    body = bytearray()
    try:
        async for chunk in request.stream():
            body += chunk
            relay.receiving = len(body)
            if len(body) > MAX_PAGE_BYTES:
                raise err(413, "FILE_TOO_LARGE")
            if sum(r.receiving + sum(map(len, r.pages.values())) for r in _relays.values()) > MAX_TOTAL_BYTES:
                raise err(503, "QUEUE_FULL", headers={"Retry-After": "10"})
    finally:
        relay.receiving = 0
    if not body:
        raise err(422, "VALIDATION_ERROR", "empty page")
    relay.count += 1
    relay.pages[relay.count] = bytes(body)
    relay.expires = time.monotonic() + TTL_S  # still in use
    relay.changed.set()
    return {"page": relay.count}


@router.get("/sessions/{session_id}/next")
async def next_page(
    session_id: str,
    after: Annotated[int, Query(ge=0)] = 0,
    x_scan_token: Annotated[str | None, Header()] = None,
) -> Response:
    """The page after `after`, or 204 when none came for a while. Asking for the next one deletes the earlier ones."""
    relay = _find(session_id, x_scan_token, lambda r: r.read_token)
    for number in [n for n in relay.pages if n <= after]:
        del relay.pages[number]
    if not relay.pages:
        relay.changed.clear()
        try:
            await asyncio.wait_for(relay.changed.wait(), WAIT_S)
        except TimeoutError:
            return Response(status_code=204)
    if not relay.pages:
        return Response(status_code=204)
    number = min(relay.pages)
    return Response(relay.pages[number], media_type="application/octet-stream", headers={"X-Page-Number": str(number)})


@router.delete("/sessions/{session_id}")
async def close(session_id: str, x_scan_token: Annotated[str | None, Header()] = None) -> Response:
    _find(session_id, x_scan_token, lambda r: r.read_token)
    del _relays[session_id]
    return Response(status_code=204)
