"""Engine adapter contract and the sandboxed subprocess runner (docs/03 §5, docs/08 §3)."""

from __future__ import annotations

import contextlib
import os
import signal
import subprocess
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

COPYLEFT = {"AGPL-3.0", "GPL-3.0"}


class EngineError(RuntimeError):
    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(message or code)
        self.code = code  # stable error code, e.g. ENGINE_TIMEOUT, PDF_CORRUPT


@dataclass
class JobContext:
    job_id: str
    workdir: Path
    timeout_s: int = 120
    progress: Any = None  # callable(pct: float, stage: str) | None
    extra: dict[str, Any] = field(default_factory=dict)

    def report(self, pct: float, stage: str) -> None:
        if self.progress:
            self.progress(pct, stage)


class Engine(Protocol):
    id: str
    license: str

    def available(self) -> bool: ...
    def run(self, ctx: JobContext, inputs: list[Path], options: dict[str, Any]) -> list[Path]: ...


def allowed(engine: Engine, allow_copyleft: bool) -> bool:
    return allow_copyleft or engine.license not in COPYLEFT


def pick(engines: Sequence[Engine], allow_copyleft: bool) -> list[Engine]:
    """Ordered fallbacks that are licensed for this deployment and installed."""
    return [e for e in engines if allowed(e, allow_copyleft) and e.available()]


def _limits(mem_mb: int, cpu_s: int, fsize_mb: int):  # type: ignore[no-untyped-def]
    def apply() -> None:  # runs in the child before exec (POSIX only)
        import resource

        resource.setrlimit(resource.RLIMIT_AS, (mem_mb * 1_048_576,) * 2)
        resource.setrlimit(resource.RLIMIT_CPU, (cpu_s, cpu_s))
        resource.setrlimit(resource.RLIMIT_FSIZE, (fsize_mb * 1_048_576,) * 2)
        os.setsid()

    return apply


def _kill_tree(proc: subprocess.Popen[bytes]) -> None:
    """Kill the engine and its children: OCRmyPDF and soffice spawn helpers that would outlive them."""
    if sys.platform != "win32":
        with contextlib.suppress(ProcessLookupError, PermissionError):
            os.killpg(proc.pid, signal.SIGKILL)  # the child called setsid(), so its pid is the group id
    proc.kill()


def run_engine(
    cmd: Sequence[str],
    *,
    cwd: Path,
    timeout_s: int = 120,
    mem_mb: int = 2048,
    fsize_mb: int = 1024,
    env: dict[str, str] | None = None,
    exit_codes: Mapping[int, str] | None = None,
) -> subprocess.CompletedProcess[bytes]:
    """Run an engine binary with a clean env, hard timeout and (on Linux) rlimits.

    `exit_codes` maps an engine's documented exit codes to our error codes; others are ENGINE_FAILED.
    Never log stdout/stderr content verbatim upstream: it can contain document text.
    """
    clean_env = {"PATH": os.environ.get("PATH", ""), "HOME": str(cwd), "LANG": "C.UTF-8", "TMPDIR": str(cwd)}
    if sys.platform == "win32":  # dev only; production runs in Linux containers
        clean_env["SYSTEMROOT"] = os.environ.get("SYSTEMROOT", "")
    clean_env.update(env or {})
    preexec = _limits(mem_mb, timeout_s + 5, fsize_mb) if sys.platform != "win32" else None
    try:
        proc = subprocess.Popen(  # noqa: S603 - argv list, no shell
            list(cmd),
            cwd=cwd,
            env=clean_env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            preexec_fn=preexec,
        )
    except FileNotFoundError as e:
        raise EngineError("ENGINE_UNAVAILABLE", f"{cmd[0]} is not installed") from e
    try:
        stdout, stderr = proc.communicate(timeout=timeout_s)
    except subprocess.TimeoutExpired as e:
        _kill_tree(proc)
        proc.communicate()  # reap it; the pipes are closed now that the whole group is gone
        raise EngineError("ENGINE_TIMEOUT", f"{Path(cmd[0]).name} exceeded {timeout_s}s") from e
    if proc.returncode != 0:
        code = (exit_codes or {}).get(proc.returncode, "ENGINE_FAILED")
        raise EngineError(code, f"{Path(cmd[0]).name} exited with {proc.returncode}")
    return subprocess.CompletedProcess(list(cmd), proc.returncode, stdout, stderr)
