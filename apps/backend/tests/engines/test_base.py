import sys
import time
from pathlib import Path

import pytest

from app.engines import EngineError, GhostscriptCompress, pick, run_engine


def test_run_engine_ok(tmp_path: Path) -> None:
    out = run_engine([sys.executable, "-c", "print('hi')"], cwd=tmp_path, capture=True)
    assert out.stdout.strip() == b"hi"


def test_run_engine_timeout(tmp_path: Path) -> None:
    with pytest.raises(EngineError) as e:
        run_engine([sys.executable, "-c", "import time; time.sleep(5)"], cwd=tmp_path, timeout_s=1)
    assert e.value.code == "ENGINE_TIMEOUT"


def test_run_engine_failure_and_missing(tmp_path: Path) -> None:
    with pytest.raises(EngineError) as e:
        run_engine([sys.executable, "-c", "raise SystemExit(3)"], cwd=tmp_path)
    assert e.value.code == "ENGINE_FAILED"
    with pytest.raises(EngineError) as e:
        run_engine(["definitely-not-a-binary-xyz"], cwd=tmp_path)
    assert e.value.code == "ENGINE_UNAVAILABLE"


def test_exit_codes_map_to_error_codes(tmp_path: Path) -> None:
    with pytest.raises(EngineError) as e:
        run_engine([sys.executable, "-c", "raise SystemExit(8)"], cwd=tmp_path, exit_codes={8: "PDF_ENCRYPTED"})
    assert e.value.code == "PDF_ENCRYPTED"


@pytest.mark.skipif(sys.platform == "win32", reason="process groups are POSIX only")
def test_timeout_kills_grandchildren(tmp_path: Path) -> None:
    # the grandchild inherits our pipes: if it survived, run_engine would block for its full 30 s
    script = "import subprocess, sys; subprocess.run([sys.executable, '-c', 'import time; time.sleep(30)'])"
    started = time.monotonic()
    with pytest.raises(EngineError) as e:
        run_engine([sys.executable, "-c", script], cwd=tmp_path, timeout_s=1)
    assert e.value.code == "ENGINE_TIMEOUT"
    assert time.monotonic() - started < 10


def test_env_is_clean(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("QUIRE_SECRET_KEY", "leak-me")
    script = "import os; print(os.environ.get('QUIRE_SECRET_KEY'))"
    out = run_engine([sys.executable, "-c", script], cwd=tmp_path, capture=True)
    assert out.stdout.strip() == b"None"


class FakeCopyleft:
    id, license = "x", "AGPL-3.0"

    def available(self) -> bool:
        return True


def test_permissive_build_drops_copyleft() -> None:
    assert pick([FakeCopyleft()], allow_copyleft=False) == []  # type: ignore[list-item]
    assert len(pick([FakeCopyleft()], allow_copyleft=True)) == 1  # type: ignore[list-item]


def test_ghostscript_command_is_safe(tmp_path: Path) -> None:
    cmd = GhostscriptCompress().command(tmp_path / "a.pdf", tmp_path / "b.pdf", "extreme")
    assert "-dSAFER" in cmd and "-dPDFSETTINGS=/screen" in cmd
    with pytest.raises(EngineError):
        GhostscriptCompress().command(tmp_path / "a.pdf", tmp_path / "b.pdf", "-dNOSAFER")
