from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health() -> None:
    assert client.get("/healthz").json()["status"] == "ok"


def test_tools_listing_and_detail() -> None:
    tools = client.get("/api/v1/tools").json()
    assert any(t["id"] == "merge" for t in tools)
    assert client.get("/api/v1/tools/compress").json()["options"]["properties"]["level"]
    assert client.get("/api/v1/tools/nope").status_code == 404


def test_validate_workflow() -> None:
    body = {"workflow": {"name": "x", "steps": [{"tool": "pdf-to-word"}, {"tool": "compress"}]}}
    r = client.post("/api/v1/workflows/validate", json=body).json()
    assert r["valid"] is False and r["issues"][0]["code"] == "TYPE_MISMATCH"


def test_agent_plan_rules_path() -> None:
    r = client.post("/api/v1/agent/plan", json={"goal": "merge and compress", "files": [{}, {}]}).json()
    assert [s["tool"] for s in r["plan"]["steps"]] == ["merge", "compress"]
    assert r["source"] == "rules"


def test_agent_plan_refuses_cracking() -> None:
    assert client.post("/api/v1/agent/plan", json={"goal": "brute force the password"}).json()["refusal"]


def test_suggest() -> None:
    r = client.post("/api/v1/inspect/suggest", json={"pages": 30, "text_ratio": 0, "size_mb": 45}).json()
    assert r["scanned"] and r["suggestions"][:2] == ["ocr", "compress"]
