"""Job endpoints (docs/06-api-spec.md § Jobs)."""

from __future__ import annotations

import asyncio
import json
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Annotated, Any

import structlog
from fastapi import APIRouter, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, Response, StreamingResponse

from app.api.ratelimit import RateLimiter
from app.config import Settings, get_settings
from app.engines import EngineError, isolated
from app.engines.html_cli import ForbiddenURL, check_url
from app.jobs.runner import InlineRunner, server_ready
from app.jobs.sniff import UnsafeArchive, sniff
from app.jobs.storage import JobFiles, purge_expired, safe_name
from app.jobs.store import TERMINAL, Job, MemoryJobStore, new_job_id, new_token
from app.registry import load_registry
from app.workflow import validate_options

router = APIRouter(prefix="/api/v1")
log = structlog.get_logger()


class State:
    """Process-wide singletons (one API process on Render free)."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.store = MemoryJobStore()
        self.files = JobFiles(settings.data_dir)
        self.runner = InlineRunner(settings.inline_concurrency)
        self.limiter = RateLimiter(settings.rate_limit_per_minute)


_state: State | None = None


def state() -> State:
    global _state
    if _state is None:
        _state = State(get_settings())
    return _state


def reset_state(settings: Settings) -> State:
    """Tests use this to get a fresh store/dir."""
    global _state
    _state = State(settings)
    return _state


def err(
    status: int, code: str, message: str = "", headers: dict[str, str] | None = None, **details: Any
) -> HTTPException:
    return HTTPException(
        status, {"error": {"code": code, "message": message or code, "details": details}}, headers=headers
    )


# These engines refuse encrypted files even when they open without a password, so they get a
# decrypted working copy, but only if the author allowed content extraction.
NEEDS_DECRYPTED = {
    "ocr",
    "pdf-to-word",
    "pdf-to-excel",
    "pdf-to-powerpoint",
    "pdf-to-markdown",
    "pdf-to-pdfa",
    "redact",
    "translate",
}


PREFLIGHT_TIMEOUT_S = 60
_preflights = threading.Semaphore(1)  # one at a time: each may use as much memory as an engine


def _preflight(paths: list[Path], tool_id: str, options: dict[str, Any], workdir: Path) -> list[int]:
    """Page counts. Refuses locked and damaged files before they are queued."""
    unlocking = tool_id == "unlock"
    try:
        with _preflights:
            return isolated.call(
                "preflight",
                cwd=workdir,
                timeout_s=PREFLIGHT_TIMEOUT_S,
                paths=[str(p) for p in paths],
                password=(options.get("password") or "") if unlocking else "",
                decrypt=tool_id in NEEDS_DECRYPTED,
                unlocking=unlocking,
                repairing=tool_id == "repair",
            )
    except EngineError as e:
        # ENGINE_FAILED: it ran out of memory or crashed the parser
        raise err(422, "PDF_CORRUPT" if e.code == "ENGINE_FAILED" else e.code) from None


def _unique_name(name: str, taken: set[str]) -> str:
    """Outputs are named after inputs, so number a file only when its stem is already used."""
    path, n = Path(name), 1
    candidate = name
    while Path(candidate).stem.lower() in taken:
        n += 1
        candidate = f"{path.stem}-{n}{path.suffix}"
    taken.add(Path(candidate).stem.lower())
    return candidate


def _job_for(job_id: str, token: str | None) -> Job:
    try:
        state().files.dir(job_id)
    except ValueError:
        raise err(404, "NOT_FOUND") from None
    job = state().store.get(job_id)
    if job is None:
        raise err(410, "JOB_EXPIRED")
    if not job.check_token(token):
        raise err(404, "NOT_FOUND")  # don't reveal that the job exists
    return job


@router.post("/jobs", status_code=202)
async def create_job(
    request: Request,
    tool: Annotated[str, Form()],
    files: Annotated[list[UploadFile], File(default_factory=list)],
    options: Annotated[str, Form()] = "{}",
    source_url: Annotated[str, Form(max_length=2000)] = "",
) -> dict[str, Any]:
    st = state()
    s = st.settings
    # rate limit, queue and body size were checked before the upload was read: see limits.py
    reg_tool = load_registry().get(tool)
    if reg_tool is None or reg_tool.runtime == "client":
        raise err(422, "VALIDATION_ERROR", f"'{tool}' is not a server tool")
    if not server_ready(tool, s.allow_copyleft):
        raise err(503, "ENGINE_UNAVAILABLE", f"'{tool}' is not available on this server")
    try:
        opts = json.loads(options)
        assert isinstance(opts, dict)
    except (json.JSONDecodeError, AssertionError):
        raise err(422, "VALIDATION_ERROR", "options must be a JSON object") from None
    problems = validate_options(opts, reg_tool.options)
    if problems:
        raise err(422, "VALIDATION_ERROR", "; ".join(problems))
    if source_url:
        if "url" not in reg_tool.accepts or files:
            raise err(422, "VALIDATION_ERROR", "this tool does not take a URL")
        try:
            _, host, _ = check_url(source_url)  # the engine checks the address again when it connects
        except ForbiddenURL:
            raise err(422, "URL_FORBIDDEN") from None
    elif not files or len(files) > s.max_files_per_job or (reg_tool.multi_file == "none" and len(files) > 1):
        raise err(422, "VALIDATION_ERROR", "wrong number of files")

    job_id = new_job_id()
    in_dir = st.files.inputs(job_id)
    saved: list[Path] = []
    pdfs: list[Path] = []
    taken: set[str] = set()
    total = 0
    try:
        for upload in files:
            dest = in_dir / _unique_name(safe_name(upload.filename or "file"), taken)
            size = 0
            with dest.open("wb") as out:
                while chunk := await upload.read(1 << 20):  # stream; never trust Content-Length
                    size += len(chunk)
                    total += len(chunk)
                    if size > s.max_file_mb * 1_048_576 or total > s.max_job_mb * 1_048_576:
                        raise err(413, "FILE_TOO_LARGE")
                    out.write(chunk)
            try:
                kinds = await asyncio.to_thread(sniff, dest)
            except UnsafeArchive:
                raise err(415, "UNSUPPORTED_TYPE", "archive rejected") from None
            if not kinds & set(reg_tool.accepts):
                raise err(415, "UNSUPPORTED_TYPE")
            if "pdf" in kinds:
                pdfs.append(dest)
            saved.append(dest)
        if pdfs:
            counts = await asyncio.to_thread(_preflight, pdfs, tool, opts, st.files.dir(job_id))
            if max(counts) > s.max_pages_heavy:
                raise err(422, "TOO_MANY_PAGES", limit=s.max_pages_heavy)
    except BaseException:  # also a full disk, or a client that went away
        st.files.delete(job_id)
        raise
    if source_url:
        dest = in_dir / f"{safe_name(host)}.url"
        dest.write_text(source_url, encoding="utf-8")
        saved.append(dest)

    token, token_hash = new_token()
    st.store.add(Job(id=job_id, tool=tool, token_hash=token_hash, meta={"input_size": total, "files": len(saved)}))
    st.runner.submit(
        st.store,
        st.files,
        job_id,
        tool,
        reg_tool.queue,
        saved,
        opts,
        allow_copyleft=s.allow_copyleft,
        ttl_minutes=s.job_ttl_minutes,
    )
    self_url = f"/api/v1/jobs/{job_id}"
    return {
        "job_id": job_id,
        "job_token": token,
        "status": "queued",
        "queue_position": st.store.queue_position(job_id),
        "links": {"self": self_url, "events": f"{self_url}/events"},
        "rate_limit_remaining": getattr(request.state, "rate_limit_remaining", 0),
    }


def _with_urls(job: Job) -> dict[str, Any]:
    d = job.public(state().store.queue_position(job.id))
    for a in d["artifacts"]:
        a["url"] = f"/api/v1/jobs/{job.id}/artifacts/{a['name']}"
    return d


@router.get("/jobs/{job_id}")
def get_job(
    job_id: str, x_job_token: Annotated[str | None, Header()] = None, t: Annotated[str | None, Query()] = None
) -> dict[str, Any]:
    return _with_urls(_job_for(job_id, x_job_token or t))


@router.get("/jobs/{job_id}/events")
async def job_events(
    job_id: str, t: Annotated[str | None, Query()] = None, x_job_token: Annotated[str | None, Header()] = None
) -> StreamingResponse:
    """Server-Sent Events. EventSource can't send headers, so the token may come as ?t=."""
    _job_for(job_id, x_job_token or t)

    async def stream():  # type: ignore[no-untyped-def]
        last = None
        while True:  # ends with the job: finished, failed, deleted or expired
            job = state().store.get(job_id)
            if job is None:
                yield 'event: failed\ndata: {"code": "JOB_EXPIRED"}\n\n'
                return
            position = state().store.queue_position(job_id)
            snapshot = (job.status, job.progress, job.stage, position)
            if snapshot != last:
                last = snapshot
                if job.status == "succeeded":
                    yield f"event: succeeded\ndata: {json.dumps(_with_urls(job))}\n\n"
                    return
                if job.status in TERMINAL:
                    yield f"event: failed\ndata: {json.dumps({'code': job.error_code})}\n\n"
                    return
                payload = {
                    "status": job.status,
                    "pct": job.progress,
                    "stage": job.stage,
                    "queue_position": position,
                }
                yield f"event: progress\ndata: {json.dumps(payload)}\n\n"
            else:
                yield ": keep-alive\n\n"
            await asyncio.sleep(0.5)

    return StreamingResponse(
        stream(), media_type="text/event-stream", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"}
    )


@router.get("/jobs/{job_id}/artifacts/{name}")
def download(
    job_id: str,
    name: str,
    x_job_token: Annotated[str | None, Header()] = None,
    t: Annotated[str | None, Query()] = None,
) -> FileResponse:
    job = _job_for(job_id, x_job_token or t)
    art = next((a for a in job.artifacts if a.name == name), None)
    path = state().files.artifact(job_id, name) if art else None
    if art is None or path is None:
        raise err(404, "NOT_FOUND")
    return FileResponse(
        path,
        media_type=art.mime,
        filename=art.name,
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/jobs/{job_id}", status_code=204, response_class=Response)
def delete_job(
    job_id: str, x_job_token: Annotated[str | None, Header()] = None, t: Annotated[str | None, Query()] = None
) -> Response:
    _job_for(job_id, x_job_token or t)
    state().store.delete(job_id)
    state().runner.cancel(job_id)
    state().files.delete(job_id)
    return Response(status_code=204)


async def janitor_loop(interval_s: float = 300, also: Callable[[], None] | None = None) -> None:
    while True:
        try:
            if also:
                also()
            await asyncio.to_thread(purge_expired, state().store, state().files)
        except Exception as e:  # noqa: BLE001 - must go on: without it nothing would ever be deleted again
            log.error("janitor_failed", error=type(e).__name__)  # no traceback: it can show file names
        await asyncio.sleep(interval_s)
