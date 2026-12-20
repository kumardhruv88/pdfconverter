import json
import time
from pathlib import Path

import pikepdf
import pytest
from fastapi.testclient import TestClient

from app.api.jobs import reset_state
from app.config import Settings
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def fresh_state(tmp_path: Path):  # type: ignore[no-untyped-def]
    return reset_state(Settings(data_dir=tmp_path / "jobs", rate_limit_per_minute=1000))


def pdf_bytes(pages: int = 2, password: str | None = None) -> bytes:
    pdf = pikepdf.new()
    for _ in range(pages):
        pdf.add_blank_page()
    import io

    buf = io.BytesIO()
    if password:
        pdf.save(buf, encryption=pikepdf.Encryption(owner="o", user=password, R=6))
    else:
        pdf.save(buf)
    return buf.getvalue()


def create(tool: str, files: list[tuple[str, bytes]], options: dict | None = None):  # type: ignore[no-untyped-def,type-arg]
    return client.post(
        "/api/v1/jobs",
        data={"tool": tool, "options": json.dumps(options or {})},
        files=[("files", (name, data, "application/octet-stream")) for name, data in files],
    )


def wait(job_id: str, token: str) -> dict:  # type: ignore[type-arg]
    for _ in range(100):
        body = client.get(f"/api/v1/jobs/{job_id}", headers={"X-Job-Token": token}).json()
        if body["status"] in ("succeeded", "failed"):
            return body
        time.sleep(0.05)
    raise AssertionError("job did not finish")


def test_compress_end_to_end() -> None:
    r = create("compress", [("report.pdf", pdf_bytes())], {"level": "recommended"})
    assert r.status_code == 202, r.text
    job = r.json()
    done = wait(job["job_id"], job["job_token"])
    assert done["status"] == "succeeded"
    art = done["artifacts"][0]
    assert art["name"].endswith("_compressed.pdf")
    dl = client.get(art["url"], headers={"X-Job-Token": job["job_token"]})
    assert dl.status_code == 200 and dl.content.startswith(b"%PDF")


def test_token_required() -> None:
    job = create("compress", [("a.pdf", pdf_bytes())]).json()
    wait(job["job_id"], job["job_token"])
    assert client.get(f"/api/v1/jobs/{job['job_id']}").status_code == 404
    assert client.get(f"/api/v1/jobs/{job['job_id']}", headers={"X-Job-Token": "nope"}).status_code == 404
    assert client.get(f"/api/v1/jobs/{job['job_id']}?t={job['job_token']}").status_code == 200


def test_sse_stream_ends_with_succeeded() -> None:
    job = create("repair", [("a.pdf", pdf_bytes())]).json()
    with client.stream("GET", f"{job['links']['events']}?t={job['job_token']}") as r:
        text = "".join(r.iter_text())
    assert "event: succeeded" in text


def test_protect_and_unlock_round_trip() -> None:
    job = create("protect", [("a.pdf", pdf_bytes())], {"password": "pw123"}).json()
    done = wait(job["job_id"], job["job_token"])
    locked = client.get(done["artifacts"][0]["url"], headers={"X-Job-Token": job["job_token"]}).content
    assert create("compress", [("locked.pdf", locked)]).json()["error"]["code"] == "PDF_ENCRYPTED"
    assert create("unlock", [("locked.pdf", locked)], {"password": "bad"}).json()["error"]["code"] == "WRONG_PASSWORD"
    job2 = create("unlock", [("locked.pdf", locked)], {"password": "pw123"}).json()
    assert wait(job2["job_id"], job2["job_token"])["status"] == "succeeded"


def test_rejects_wrong_type_even_with_pdf_extension() -> None:
    r = create("compress", [("evil.pdf", b"MZ\x90\x00 not a pdf")])
    assert r.status_code == 415


def test_rejects_bad_options_and_client_tools() -> None:
    assert create("compress", [("a.pdf", pdf_bytes())], {"level": "max"}).status_code == 422
    assert create("protect", [("a.pdf", pdf_bytes())]).status_code == 422  # password required
    assert create("merge", [("a.pdf", pdf_bytes())]).status_code == 422  # runs in the browser


def test_file_size_limit(tmp_path: Path) -> None:
    reset_state(Settings(data_dir=tmp_path / "j", max_file_mb=0, rate_limit_per_minute=1000))
    r = create("compress", [("a.pdf", pdf_bytes())])
    assert r.status_code == 413 and r.json()["error"]["code"] == "FILE_TOO_LARGE"


def test_rate_limit(tmp_path: Path) -> None:
    reset_state(Settings(data_dir=tmp_path / "j", rate_limit_per_minute=2))
    codes = [create("repair", [("a.pdf", pdf_bytes())]).status_code for _ in range(3)]
    assert codes == [202, 202, 429]


def test_delete_removes_files(fresh_state) -> None:  # type: ignore[no-untyped-def]
    job = create("repair", [("a.pdf", pdf_bytes())]).json()
    wait(job["job_id"], job["job_token"])
    assert client.delete(f"/api/v1/jobs/{job['job_id']}", headers={"X-Job-Token": job["job_token"]}).status_code == 204
    assert not fresh_state.files.dir(job["job_id"]).exists()
    assert client.get(f"/api/v1/jobs/{job['job_id']}?t={job['job_token']}").status_code == 410


def test_tools_report_availability() -> None:
    tools = {t["id"]: t for t in client.get("/api/v1/tools").json()}
    assert tools["merge"]["available"] and tools["compress"]["available"]  # pikepdf fallback
    assert not tools["ocr"]["available"]
