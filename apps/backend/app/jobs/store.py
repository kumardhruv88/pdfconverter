"""Job metadata store. In-process (MemoryJobStore) for Render free / single instance.

A Valkey-backed store with the same interface replaces it when API and workers run as
separate processes. Never stores file content, file names in logs, or option secrets.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
import threading
import time
from dataclasses import asdict, dataclass, field
from typing import Any

TERMINAL = {"succeeded", "failed", "expired"}


def new_job_id() -> str:
    # time-sortable, unguessable in practice (still not treated as a secret: see job tokens)
    return f"j_{int(time.time() * 1000):012x}{secrets.token_hex(8)}"


def new_token() -> tuple[str, str]:
    """Returns (token for the client, sha256 hash to store)."""
    token = secrets.token_urlsafe(32)
    return token, hashlib.sha256(token.encode()).hexdigest()


@dataclass
class Artifact:
    name: str
    size: int
    mime: str


@dataclass
class Job:
    id: str
    tool: str
    token_hash: str
    status: str = "queued"
    progress: float = 0.0
    stage: str = ""
    created_at: float = field(default_factory=time.time)
    started_at: float | None = None
    completed_at: float | None = None
    expires_at: float | None = None
    error_code: str | None = None
    artifacts: list[Artifact] = field(default_factory=list)
    meta: dict[str, Any] = field(default_factory=dict)

    def check_token(self, token: str | None) -> bool:
        if not token:
            return False
        return hmac.compare_digest(self.token_hash, hashlib.sha256(token.encode()).hexdigest())

    def public(self, queue_position: int | None = None) -> dict[str, Any]:
        d = asdict(self)
        d.pop("token_hash")
        d["job_id"] = d.pop("id")
        if queue_position is not None:
            d["queue_position"] = queue_position
        return d


class MemoryJobStore:
    def __init__(self) -> None:
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()

    def add(self, job: Job) -> None:
        with self._lock:
            self._jobs[job.id] = job

    def get(self, job_id: str) -> Job | None:
        with self._lock:
            return self._jobs.get(job_id)

    def update(self, job_id: str, **changes: Any) -> Job | None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job:
                for k, v in changes.items():
                    setattr(job, k, v)
            return job

    def delete(self, job_id: str) -> None:
        with self._lock:
            self._jobs.pop(job_id, None)

    def queue_position(self, job_id: str) -> int:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job or job.status != "queued":
                return 0
            return sum(
                1 for j in self._jobs.values() if j.status in ("queued", "running") and j.created_at < job.created_at
            )

    def active_count(self) -> int:
        with self._lock:
            return sum(1 for j in self._jobs.values() if j.status in ("queued", "running"))

    def expired(self, now: float) -> list[Job]:
        with self._lock:
            return [j for j in self._jobs.values() if j.expires_at is not None and j.expires_at <= now]
