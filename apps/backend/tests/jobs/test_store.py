import time
from pathlib import Path

import pytest

from app.jobs.storage import JobFiles, purge_expired, safe_name
from app.jobs.store import Job, MemoryJobStore, new_job_id, new_token


def test_token_check() -> None:
    token, h = new_token()
    job = Job(id=new_job_id(), tool="compress", token_hash=h)
    assert job.check_token(token)
    assert not job.check_token("guess")
    assert not job.check_token(None)
    assert "token_hash" not in job.public()


def test_queue_position() -> None:
    store = MemoryJobStore()
    a = Job(id="j_1", tool="x", token_hash="", created_at=1)
    b = Job(id="j_2", tool="x", token_hash="", created_at=2)
    store.add(a)
    store.add(b)
    assert store.queue_position("j_2") == 1
    store.update("j_1", status="succeeded")
    assert store.queue_position("j_2") == 0


def test_safe_name() -> None:
    assert safe_name("../../etc/passwd") == "passwd"
    assert safe_name("C:\\Users\\me\\report final.pdf") == "report final.pdf"
    assert safe_name("...") == "file"


def test_artifact_path_traversal_blocked(tmp_path: Path) -> None:
    files = JobFiles(tmp_path)
    (files.outputs("j_abc") / "ok.pdf").write_bytes(b"x")
    assert files.artifact("j_abc", "ok.pdf") is not None
    assert files.artifact("j_abc", "../in/secret.pdf") is None
    with pytest.raises(ValueError):
        files.dir("../../x")


def test_janitor_purges_expired(tmp_path: Path) -> None:
    store, files = MemoryJobStore(), JobFiles(tmp_path)
    store.add(Job(id="j_aa", tool="x", token_hash="", expires_at=time.time() - 1))
    store.add(Job(id="j_bb", tool="x", token_hash="", expires_at=time.time() + 600))
    files.inputs("j_aa")
    files.inputs("j_bb")
    assert purge_expired(store, files) == 1
    assert store.get("j_aa") is None and not files.dir("j_aa").exists()
    assert store.get("j_bb") is not None and files.dir("j_bb").exists()
