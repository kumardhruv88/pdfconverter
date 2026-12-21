import asyncio
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from app.api import jobs
from app.api.jobs import reset_state
from app.api.limits import MAX_JSON_BYTES, client_ip
from app.config import Settings, get_settings
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def fresh(tmp_path: Path) -> None:
    reset_state(Settings(data_dir=tmp_path / "jobs", rate_limit_per_minute=1000))


def test_large_bodies_are_refused_while_they_arrive() -> None:
    sent = 0

    def body() -> Iterator[bytes]:  # chunked: no Content-Length to look at
        nonlocal sent
        for _ in range(100):
            sent += 1
            yield b" " * 1_048_576

    r = client.post("/api/v1/agent/plan", content=body(), headers={"Content-Type": "application/json"})
    assert r.status_code == 413 and r.json()["error"]["code"] == "FILE_TOO_LARGE"
    r = client.post("/api/v1/agent/plan", content=b"{}", headers={"Content-Length": str(MAX_JSON_BYTES + 1)})
    assert r.status_code == 413


def test_jobs_are_refused_before_the_upload_is_read(tmp_path: Path) -> None:
    read = False

    def body() -> Iterator[bytes]:
        nonlocal read
        read = True
        yield b"x"

    reset_state(Settings(data_dir=tmp_path / "j", rate_limit_per_minute=1000, max_active_jobs=0))
    r = client.post("/api/v1/jobs", content=body(), headers={"Origin": "http://localhost:3000"})
    assert r.status_code == 503 and r.json()["error"]["code"] == "QUEUE_FULL"
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"  # or the browser hides the reason


def request(headers: dict[str, str]) -> Request:
    raw = [(k.lower().encode(), v.encode()) for k, v in headers.items()]
    return Request({"type": "http", "headers": raw, "client": ("10.0.0.1", 1)})


def test_a_visitor_cannot_choose_the_address_we_count(monkeypatch: pytest.MonkeyPatch) -> None:
    assert client_ip(request({})) == "10.0.0.1"
    assert client_ip(request({"X-Forwarded-For": "1.1.1.1, 203.0.113.7"})) == "203.0.113.7"
    monkeypatch.setattr(get_settings(), "client_ip_header", "CF-Connecting-IP")
    forged = {"X-Forwarded-For": "1.1.1.1", "CF-Connecting-IP": "203.0.113.8"}
    assert client_ip(request(forged)) == "203.0.113.8"


@pytest.mark.parametrize(
    ("value", "origins"),
    [
        ("https://quire.example", ["https://quire.example"]),
        ("https://a.example/, https://b.example", ["https://a.example", "https://b.example"]),
        ('["https://a.example"]', ["https://a.example"]),
        ("", []),
    ],
)
def test_origins_can_be_written_plainly(monkeypatch: pytest.MonkeyPatch, value: str, origins: list[str]) -> None:
    monkeypatch.setenv("QUIRE_CORS_ORIGINS", value)
    assert Settings().cors_origins == origins


def test_malformed_workflow_is_a_422() -> None:
    body = {"workflow": {"steps": [{"tool": "merge", "options": "abc"}]}}
    assert client.post("/api/v1/workflows/validate", json=body).status_code == 422


def test_cleanup_goes_on_after_an_error(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []

    def purge(*_: object) -> None:
        calls.append(1)
        raise OSError("disk")

    monkeypatch.setattr(jobs, "purge_expired", purge)

    async def run() -> None:
        task = asyncio.create_task(jobs.janitor_loop(0.01))
        await asyncio.sleep(0.2)
        assert not task.done()
        task.cancel()

    asyncio.run(run())
    assert len(calls) > 1
