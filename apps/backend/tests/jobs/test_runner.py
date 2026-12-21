import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from app.engines import JobContext, run_engine
from app.jobs import runner
from app.jobs.runner import InlineRunner
from app.jobs.storage import JobFiles
from app.jobs.store import Job, MemoryJobStore


class Slow:
    """Two files of up to 20 seconds each."""

    id, license = "slow", "MIT"
    started = 0

    def available(self) -> bool:
        return True

    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]:
        for _ in range(2):
            Slow.started += 1
            run_engine([sys.executable, "-c", "import time; time.sleep(20)"], cwd=ctx.workdir, timeout_s=ctx.timeout_s)
        return []


def until(check: Callable[[], bool]) -> None:
    end = time.monotonic() + 8
    while not check():
        assert time.monotonic() < end, "timed out"
        time.sleep(0.02)


@pytest.fixture
def start(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):  # type: ignore[no-untyped-def]
    monkeypatch.setitem(runner.TOOL_ENGINES, "slow", [Slow()])
    Slow.started = 0
    store, files, run = MemoryJobStore(), JobFiles(tmp_path), InlineRunner()

    def submit(job_id: str) -> None:
        store.add(Job(id=job_id, tool="slow", token_hash=""))
        files.inputs(job_id)
        run.submit(store, files, job_id, "slow", "pdf", [], {}, allow_copyleft=True, ttl_minutes=1)

    return store, files, run, submit


def test_deleting_a_job_stops_it_and_frees_the_worker(start) -> None:  # type: ignore[no-untyped-def]
    store, files, run, submit = start
    submit("j_a1")
    submit("j_a2")
    submit("j_a3")
    until(lambda: Slow.started == 1 and run.running["j_a1"].process is not None)
    for job_id in ("j_a2", "j_a1"):  # one that waits, one that runs
        store.delete(job_id)
        run.cancel(job_id)
        files.delete(job_id)
    until(lambda: store.get("j_a3").status == "running" and run.running["j_a3"].process is not None)
    assert Slow.started == 2  # the first job's second file and the second job never ran
    assert not files.dir("j_a1").exists() and not files.dir("j_a2").exists()
    store.delete("j_a3")
    run.cancel("j_a3")
    until(lambda: not run.running)


def test_the_time_limit_is_for_the_whole_job(start, monkeypatch: pytest.MonkeyPatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setitem(runner.JOB_TIMEOUTS, "pdf", 1)
    store, _, _, submit = start
    submit("j_b1")
    until(lambda: store.get("j_b1").status == "failed")
    assert store.get("j_b1").error_code == "ENGINE_TIMEOUT" and Slow.started == 1
