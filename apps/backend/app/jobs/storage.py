"""Job files on a local volume: /data/jobs/{job_id}/{in,out}. Ephemeral by design (ADR-0006)."""

from __future__ import annotations

import contextlib
import re
import shutil
import time
from pathlib import Path

from app.jobs.store import MemoryJobStore

_SAFE = re.compile(r"[^A-Za-z0-9._ -]+")


def safe_name(name: str, fallback: str = "file") -> str:
    """Client file names are untrusted: strip paths and odd characters, keep the extension."""
    base = Path(name.replace("\\", "/")).name
    base = _SAFE.sub("_", base).strip(" .")[:120]
    return base or fallback


class JobFiles:
    def __init__(self, root: Path) -> None:
        self.root = root.resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def dir(self, job_id: str) -> Path:
        if not re.fullmatch(r"j_[0-9a-f]+", job_id):
            raise ValueError("bad job id")
        return self.root / job_id

    def inputs(self, job_id: str) -> Path:
        p = self.dir(job_id) / "in"
        p.mkdir(parents=True, exist_ok=True)
        return p

    def outputs(self, job_id: str) -> Path:
        p = self.dir(job_id) / "out"
        p.mkdir(parents=True, exist_ok=True)
        return p

    def artifact(self, job_id: str, name: str) -> Path | None:
        out = self.dir(job_id) / "out"
        candidate = (out / name).resolve()
        if candidate.parent != out.resolve() or not candidate.is_file():
            return None
        return candidate

    def delete(self, job_id: str) -> None:
        shutil.rmtree(self.dir(job_id), ignore_errors=True)


def purge_expired(store: MemoryJobStore, files: JobFiles, now: float | None = None) -> int:
    """Janitor: delete files and metadata of expired jobs. Returns how many were purged."""
    now = time.time() if now is None else now
    expired = store.expired(now)
    for job in expired:
        files.delete(job.id)
        store.delete(job.id)
    # orphans (e.g. after a restart, the in-memory store is empty but files remain)
    known_cutoff = now - 2 * 3600
    for d in files.root.glob("j_*"):
        with contextlib.suppress(FileNotFoundError):  # deleted by its owner a moment ago
            if d.is_dir() and store.get(d.name) is None and d.stat().st_mtime < known_cutoff:
                shutil.rmtree(d, ignore_errors=True)
    return len(expired)
