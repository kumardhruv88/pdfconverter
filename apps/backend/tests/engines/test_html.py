"""SSRF gate (docs/08 §4). HTML to PDF must not ship unless these pass."""

import gzip
import http.server
import socket
import threading
from collections.abc import Iterator
from pathlib import Path

import pytest

from app.engines import EngineError, JobContext, html_cli
from app.engines.html import WeasyPrintHtml
from app.engines.html_cli import ForbiddenURL, Guard, check_url, is_public, resolve
from tests.engines.test_real_engines import need


@pytest.mark.parametrize(
    "address",
    [
        "127.0.0.1", "127.8.8.8", "0.0.0.0", "10.0.0.1", "172.16.0.1", "192.168.1.1", "169.254.169.254",  # noqa: S104
        "100.64.0.1", "192.0.0.1", "198.18.0.1", "224.0.0.1", "239.1.1.1", "240.0.0.1", "255.255.255.255",
        "::", "::1", "::127.0.0.1", "fe80::1", "fe80::1%eth0", "fc00::1", "fd00:ec2::254", "ff02::1",
        "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:169.254.169.254", "2002:7f00:1::", "2002:a00:1::",
        "64:ff9b::7f00:1", "64:ff9b::a9fe:a9fe", "2001:0:4136:e378:8000:63bf:3fff:fdd2", "2001:db8::1",
    ],
)  # fmt: skip
def test_internal_addresses_are_refused(address: str) -> None:
    assert not is_public(address)


@pytest.mark.parametrize("address", ["1.1.1.1", "93.184.216.34", "2606:4700:4700::1111", "::ffff:1.1.1.1"])
def test_public_addresses_are_allowed(address: str) -> None:
    assert is_public(address)


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd", "ftp://example.com/", "gopher://example.com/", "data:text/html,hi", "javascript:1",
        "http://", "//example.com", "example.com", "http://example.com:22/", "http://example.com:6379/",
        "http://user:pw@example.com/", "http://example.com@127.0.0.1:99999/", "http://exa mple.com/",
        "http://example.com/\r\nHost: internal", "http://[::1",
    ],
)  # fmt: skip
def test_odd_urls_are_refused(url: str) -> None:
    with pytest.raises(ForbiddenURL):
        check_url(url)


# "localhost" in the spellings that parsers disagree about; getaddrinfo understands them
@pytest.mark.parametrize("host", ["localhost", "127.0.0.1", "127.1", "2130706433", "0x7f000001", "0177.0.0.1", "::1"])
def test_loopback_spellings_never_resolve(host: str) -> None:
    with pytest.raises((ForbiddenURL, ConnectionError)):
        resolve(host, 80)


def test_one_private_answer_poisons_the_name(monkeypatch: pytest.MonkeyPatch) -> None:
    answers = [(2, 1, 6, "", (a, 80)) for a in ("1.1.1.1", "10.0.0.5")]
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: answers)
    with pytest.raises(ForbiddenURL):
        resolve("rebind.example", 80)


class Site(http.server.BaseHTTPRequestHandler):
    hits: list[str] = []

    def do_GET(self) -> None:
        Site.hits.append(self.path)
        if self.path.startswith("/to?"):
            self.send_response(302)
            self.send_header("Location", self.path[4:])
            self.end_headers()
            return
        body = {
            "/bomb": gzip.compress(b"\0" * 5_000_000),
            "/page": b"<h1>Hello page</h1><img src='http://internal.example/secret'>",
        }.get(self.path, b"ok")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        if self.path == "/bomb":
            self.send_header("Content-Encoding", "gzip")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args: object) -> None:
        pass


@pytest.fixture
def web(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[str]]:
    """`public.example` leads to a local test server, `internal.example` to a private address."""
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    lookups: list[str] = []

    def fake_dns(host: str, port: int, **_: object) -> list[tuple]:  # type: ignore[type-arg]
        lookups.append(host)
        return [(2, 1, 6, "", ("93.184.216.34" if host == "public.example" else "10.0.0.5", port))]

    connected: list[tuple[str, int]] = []

    def fake_connect(address: tuple[str, int], *args: object, **kw: object) -> socket.socket:
        connected.append(address)
        assert address[0] == "93.184.216.34", "connected to an address that was not checked"
        sock = socket.socket()
        sock.settimeout(5)
        sock.connect(("127.0.0.1", server.server_port))
        return sock

    monkeypatch.setattr(html_cli.socket, "getaddrinfo", fake_dns)
    monkeypatch.setattr(html_cli.socket, "create_connection", fake_connect)
    Site.hits = []
    yield lookups
    server.shutdown()


def test_connects_to_the_checked_address_with_one_lookup(web: list[str]) -> None:
    url, body, _ = Guard().get("http://public.example/x")
    assert (url, body, web) == ("http://public.example/x", b"ok", ["public.example"])


@pytest.mark.parametrize(
    "target", ["http://internal.example/", "http://127.0.0.1/", "file:///etc/passwd", "http://public.example:22/"]
)
def test_redirects_are_checked_too(web: list[str], target: str) -> None:
    with pytest.raises(ForbiddenURL):
        Guard().get(f"http://public.example/to?{target}")


def test_redirect_limit(web: list[str]) -> None:
    loop = "/to?http://public.example" * 6
    with pytest.raises(ValueError, match="redirects"):
        Guard().get(f"http://public.example{loop}/x")
    assert len(Site.hits) == 4


def test_size_limit_counts_decompressed_bytes(web: list[str]) -> None:
    with pytest.raises(ValueError, match="size"):
        Guard(max_bytes=1_000_000).get("http://public.example/bomb")


def test_time_limit(web: list[str]) -> None:
    with pytest.raises(TimeoutError):
        Guard(deadline_s=0).get("http://public.example/x")


@pytest.mark.engine
def test_renders_a_page_without_loading_internal_images(web: list[str], tmp_path: Path) -> None:
    need(WeasyPrintHtml())
    out = tmp_path / "o.pdf"
    job = {"url": "http://public.example/page", "dst": str(out), "pageSize": "A4", "landscape": False, "media": "print"}
    assert html_cli.main(job) == 0
    assert out.read_bytes().startswith(b"%PDF")
    assert "internal.example" in web and Site.hits == ["/page"]


@pytest.mark.engine
@pytest.mark.parametrize("landscape", [False, True])
def test_html_file_to_pdf(tmp_path: Path, landscape: bool) -> None:
    import pikepdf

    engine = need(WeasyPrintHtml())
    secret = tmp_path / "secret.txt"
    secret.write_text("TOP-SECRET-MARKER")
    page = tmp_path / "page.html"
    page.write_text(
        f"<h1>नमस्ते Hello</h1><script>document.write('js-ran')</script>"
        f"<link rel=attachment href='{secret.as_uri()}'><iframe src='{secret.as_uri()}'></iframe>",
        encoding="utf-8",
    )
    [out] = engine.run(JobContext("j_test", tmp_path), [page], {"landscape": landscape})
    with pikepdf.open(out) as pdf:
        _, _, w, h = (float(v) for v in pdf.pages[0].mediabox)
        assert (w > h) is landscape
        assert not pdf.attachments
    from tests.engines.test_convert_and_redact import all_bytes

    assert b"TOP-SECRET-MARKER" not in all_bytes(out)


@pytest.mark.engine
def test_internal_url_fails_with_a_clear_code(tmp_path: Path) -> None:
    engine = need(WeasyPrintHtml())
    (tmp_path / "x.url").write_text("http://169.254.169.254/latest/meta-data/")
    with pytest.raises(EngineError) as e:
        engine.run(JobContext("j_test", tmp_path), [tmp_path / "x.url"], {})
    assert e.value.code == "URL_FORBIDDEN"


def test_addresses_with_other_letters(web: list[str]) -> None:
    Guard().get("http://public.example/wiki/Köln?q=ü&x=%20")
    assert Site.hits == ["/wiki/K%C3%B6ln?q=%C3%BC&x=%20"]
