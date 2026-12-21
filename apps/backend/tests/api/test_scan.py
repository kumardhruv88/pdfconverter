from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.api import scan
from app.main import app

client = TestClient(app)
URL = "/api/v1/scan/sessions"


@pytest.fixture(autouse=True)
def fresh(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setattr(scan, "WAIT_S", 0.05)
    scan.reset()
    yield
    scan.reset()


def head(token: str) -> dict[str, str]:
    return {"X-Scan-Token": token}


def test_pages_arrive_in_order_and_are_deleted() -> None:
    s = client.post(URL).json()
    url, add, read = f"{URL}/{s['id']}", head(s["add_token"]), head(s["read_token"])
    for body in (b"one", b"two"):
        assert client.post(f"{url}/pages", content=body, headers=add).status_code == 201
    first = client.get(f"{url}/next", headers=read)
    assert (first.content, first.headers["x-page-number"]) == (b"one", "1")
    assert client.get(f"{url}/next", headers=read).content == b"one"  # a lost reply can be asked for again
    assert client.get(f"{url}/next?after=1", headers=read).content == b"two"
    assert client.get(f"{url}/next?after=2", headers=read).status_code == 204
    assert scan._relays[s["id"]].pages == {}
    assert client.delete(url, headers=read).status_code == 204
    assert client.post(f"{url}/pages", content=b"x", headers=add).status_code == 404


def test_each_token_does_one_thing() -> None:
    s = client.post(URL).json()
    url, add, read = f"{URL}/{s['id']}", head(s["add_token"]), head(s["read_token"])
    assert client.get(f"{url}/next", headers=add).status_code == 404
    assert client.delete(url, headers=add).status_code == 404
    assert client.post(f"{url}/pages", content=b"x", headers=read).status_code == 404
    assert client.post(f"{url}/pages", content=b"x").status_code == 404


def test_limits(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(scan, "MAX_PAGE_BYTES", 10)
    monkeypatch.setattr(scan, "MAX_TOTAL_BYTES", 15)
    monkeypatch.setattr(scan, "MAX_PAGES", 2)
    s = client.post(URL).json()
    url, add = f"{URL}/{s['id']}/pages", head(s["add_token"])
    codes = [client.post(url, content=b"x" * n, headers=add).status_code for n in (11, 0, 10, 10, 5, 1)]
    assert codes == [413, 422, 201, 503, 201, 422]


def test_sessions_expire_and_are_rate_limited() -> None:
    s = client.post(URL).json()
    scan._relays[s["id"]].expires = 0
    assert client.get(f"{URL}/{s['id']}/next", headers=head(s["read_token"])).status_code == 404
    assert [client.post(URL).status_code for _ in range(10)][-1] == 429


def test_one_address_cannot_take_all_sessions() -> None:
    assert [client.post(URL).status_code for _ in range(6)] == [201] * 5 + [503]
