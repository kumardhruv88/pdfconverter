"""Executes a job: pick engines (with fallback), run, record artifacts, set expiry.

Inline mode (default) runs in a small thread pool inside the API process, which fits
Render's free plan. The same `execute()` is what a Celery task calls in worker mode.
"""

from __future__ import annotations

import mimetypes
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import structlog

from app.engines import TOOL_ENGINES, EngineError, JobContext, pick
from app.engines.base import current_job
from app.jobs.storage import JobFiles
from app.jobs.store import Artifact, MemoryJobStore

log = structlog.get_logger()

# slim containers have no /etc/mime.types, so register what we produce
_OOXML = "application/vnd.openxmlformats-officedocument"
mimetypes.add_type(f"{_OOXML}.wordprocessingml.document", ".docx")
mimetypes.add_type(f"{_OOXML}.spreadsheetml.sheet", ".xlsx")
mimetypes.add_type(f"{_OOXML}.presentationml.presentation", ".pptx")
mimetypes.add_type("text/markdown", ".md")

# problems with the input or the options: another engine can't fix them
FINAL_ERRORS = {
    "PDF_ENCRYPTED",
    "WRONG_PASSWORD",
    "VALIDATION_ERROR",
    "LANGUAGE_UNAVAILABLE",
    "OCR_REQUIRED",
    "NO_TEXT",
    "URL_FORBIDDEN",
    "URL_UNREACHABLE",
    "NOTHING_TO_REDACT",
    "TOO_MANY_PAGES",
    "TRANSLATION_FAILED",
    "CANCELLED",
}

TIMEOUTS = {"pdf": 120, "office": 180, "ocr": 600, "render": 60, "ai": 900}  # one step
# the whole job, all its files and fallbacks: others are waiting for the same worker
JOB_TIMEOUTS = {"pdf": 300, "office": 600, "ocr": 1200, "render": 120, "ai": 1800}


def server_ready(tool_id: str, allow_copyleft: bool) -> bool:
    return bool(pick(TOOL_ENGINES.get(tool_id, []), allow_copyleft))


def execute(
    store: MemoryJobStore,
    files: JobFiles,
    job_id: str,
    tool_id: str,
    queue: str | None,
    inputs: list[Path],
    options: dict[str, Any],
    *,
    allow_copyleft: bool,
    ttl_minutes: int,
    on_start: Callable[[JobContext], None] | None = None,
) -> None:
    if store.get(job_id) is None:  # deleted while it waited
        files.delete(job_id)
        return
    store.update(job_id, status="running", started_at=time.time(), stage="starting")
    ctx = JobContext(
        job_id=job_id,
        workdir=files.dir(job_id),
        timeout_s=TIMEOUTS.get(queue or "pdf", 120),
        deadline=time.monotonic() + JOB_TIMEOUTS.get(queue or "pdf", 300),
        progress=lambda pct, stage: store.update(job_id, progress=round(pct, 3), stage=stage),
    )
    if on_start:
        on_start(ctx)
    token = current_job.set(ctx)
    started = time.monotonic()
    error: str | None = None
    outputs: list[Path] = []
    used: str | None = None
    engines = pick(TOOL_ENGINES.get(tool_id, []), allow_copyleft)
    if not engines:
        error = "ENGINE_UNAVAILABLE"
    for engine in engines:
        try:
            outputs = engine.run(ctx, inputs, options)
            error, used = None, engine.id
            break
        except EngineError as e:
            error = e.code
            if e.code in FINAL_ERRORS:
                break
        except Exception:  # noqa: BLE001 - engine bug: try the next one, never leak details
            error = "ENGINE_FAILED"
    current_job.reset(token)
    options.clear()  # drop passwords and other secrets from memory as soon as possible

    if store.get(job_id) is None:  # deleted while it ran
        files.delete(job_id)
        log.info("job_deleted", job_id=job_id, tool=tool_id, ms=int((time.monotonic() - started) * 1000))
        return
    now = time.time()
    expires = now + ttl_minutes * 60
    if error:
        store.update(job_id, status="failed", error_code=error, completed_at=now, expires_at=expires)
    else:
        artifacts = [
            Artifact(
                name=p.name, size=p.stat().st_size, mime=mimetypes.guess_type(p.name)[0] or "application/octet-stream"
            )
            for p in outputs
        ]
        out_size = sum(a.size for a in artifacts)
        job = store.get(job_id)
        meta = {**(job.meta if job else {}), "output_size": out_size, "engine": used}
        if "untranslated" in ctx.extra:
            meta["untranslated"] = ctx.extra["untranslated"]
        store.update(
            job_id,
            status="succeeded",
            progress=1.0,
            stage="done",
            artifacts=artifacts,
            completed_at=now,
            expires_at=expires,
            meta=meta,
        )
    # structured log: ids, tool, outcome, timing. Never names, content or options.
    log.info(
        "job_finished",
        job_id=job_id,
        tool=tool_id,
        status="failed" if error else "succeeded",
        error=error,
        engine=used,
        ms=int((time.monotonic() - started) * 1000),
    )


class InlineRunner:
    def __init__(self, concurrency: int = 1) -> None:
        self.pool = ThreadPoolExecutor(max_workers=concurrency, thread_name_prefix="quire-job")
        self.running: dict[str, JobContext] = {}

    def submit(self, *args: Any, **kwargs: Any) -> None:
        self.pool.submit(self._run, *args, **kwargs)

    def _run(self, store: MemoryJobStore, files: JobFiles, job_id: str, *args: Any, **kwargs: Any) -> None:
        def started(ctx: JobContext) -> None:
            self.running[job_id] = ctx

        try:
            execute(store, files, job_id, *args, on_start=started, **kwargs)
        except Exception as e:  # noqa: BLE001 - the pool would swallow it and the job would run forever
            log.error("job_crashed", job_id=job_id, error=type(e).__name__)
            store.update(job_id, status="failed", error_code="ENGINE_FAILED", expires_at=time.time() + 600)
        finally:
            self.running.pop(job_id, None)

    def cancel(self, job_id: str) -> None:
        """Take the job out of the store first: one that hasn't started yet is skipped because of that."""
        if ctx := self.running.get(job_id):
            ctx.cancel()
