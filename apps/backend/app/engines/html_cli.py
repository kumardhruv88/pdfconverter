"""Standalone script: `python -I html_cli.py job.json`. HTML or a web page → PDF with WeasyPrint (BSD-3).

WeasyPrint runs no JavaScript, and every request it makes goes through `Guard.get` below, which is the
SSRF gate (docs/08 §4): only public addresses, checked on the address we actually connect to.
"""

from __future__ import annotations

import http.client
import ipaddress
import json
import socket
import ssl
import sys
import time
import zlib
from pathlib import Path
from typing import Any
from urllib.parse import quote, urljoin, urlsplit

FORBIDDEN, UNREACHABLE = 24, 25  # exit codes, see html.py
PORTS = {"http": 80, "https": 443}
MAX_REDIRECTS = 3
MAX_BYTES = 50 * 1_048_576
MAX_REQUESTS = 300
AGENT = "Mozilla/5.0 (compatible; html-to-pdf)"


class ForbiddenURL(ValueError):
    pass


def is_public(address: str) -> bool:
    """False for loopback, private, link-local (cloud metadata), multicast, reserved, and for IPv6
    forms that carry an IPv4 address inside (mapped, 6to4, NAT64, Teredo)."""
    ip = ipaddress.ip_address(address.split("%")[0])
    if isinstance(ip, ipaddress.IPv6Address):
        inner = ip.ipv4_mapped or ip.sixtofour
        if ip.teredo or ip in ipaddress.ip_network("64:ff9b::/96") or ip in ipaddress.ip_network("::/96"):
            return False
        if inner:
            return is_public(str(inner))
    return ip.is_global and not (ip.is_multicast or ip.is_reserved or ip.is_unspecified)


def check_url(url: str) -> tuple[str, str, int]:
    """Scheme, host and port of an acceptable URL."""
    try:
        parts = urlsplit(url)
        scheme, host, port = parts.scheme.lower(), parts.hostname, parts.port
    except ValueError as e:
        raise ForbiddenURL("malformed URL") from e
    if scheme not in PORTS or not host:
        raise ForbiddenURL("only http and https URLs are allowed")
    if port not in (None, 80, 443):
        raise ForbiddenURL("only ports 80 and 443 are allowed")
    if parts.username or parts.password:
        raise ForbiddenURL("URLs with credentials are not allowed")
    if any(ord(c) <= 32 or ord(c) == 127 for c in url):
        raise ForbiddenURL("malformed URL")
    return scheme, host, port or PORTS[scheme]


def resolve(host: str, port: int) -> str:
    """One DNS lookup. If any answer is not public the name is refused, not just that answer."""
    try:
        name = host.encode("idna").decode() if not host.isascii() else host
        found = {str(i[4][0]) for i in socket.getaddrinfo(name, port, type=socket.SOCK_STREAM)}
    except (OSError, UnicodeError) as e:
        raise ConnectionError("name not found") from e
    if not found or not all(is_public(a) for a in found):
        raise ForbiddenURL("address is not public")
    return sorted(found, key=lambda a: ":" in a)[0]  # prefer IPv4: containers often have no IPv6 route


class _Pinned(http.client.HTTPConnection):
    """Connects to the address that was checked, never resolving the name again (DNS rebinding)."""

    def __init__(self, scheme: str, host: str, port: int, address: str, timeout: float) -> None:
        super().__init__(host, port, timeout=timeout)
        self.scheme, self.address = scheme, address
        self.default_port = PORTS[scheme]

    def connect(self) -> None:
        self.sock = socket.create_connection((self.address, self.port), self.timeout)
        if self.scheme == "https":
            self.sock = ssl.create_default_context().wrap_socket(self.sock, server_hostname=self.host)


class Guard:
    def __init__(self, deadline_s: float = 45, max_bytes: int = MAX_BYTES) -> None:
        self.deadline = time.monotonic() + deadline_s
        self.budget = max_bytes  # shared by all requests, counted after decompression
        self.requests = 0

    def _timeout(self) -> float:
        left = self.deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError("time budget used up")
        return min(10.0, left)

    def _read(self, res: http.client.HTTPResponse) -> bytes:
        encoding = (res.headers.get("Content-Encoding") or "identity").lower()
        inflate = {"gzip": zlib.decompressobj(31), "deflate": zlib.decompressobj()}.get(encoding)
        if inflate is None and encoding != "identity":
            raise ValueError("unsupported encoding")
        out = bytearray()
        while chunk := res.read(65536):
            self._timeout()
            while chunk:
                piece = inflate.decompress(chunk, 1_048_576) if inflate else chunk
                chunk = inflate.unconsumed_tail if inflate else b""
                self.budget -= len(piece)
                if self.budget < 0:
                    raise ValueError("size budget used up")
                out += piece
        return bytes(out)

    def get(self, url: str) -> tuple[str, bytes, Any]:
        """Follows up to three redirects, checking each hop. Returns final URL, body, headers."""
        for _ in range(MAX_REDIRECTS + 1):
            self.requests += 1
            if self.requests > MAX_REQUESTS:
                raise ValueError("too many requests")
            scheme, host, port = check_url(url)
            conn = _Pinned(scheme, host, port, resolve(host, port), self._timeout())
            try:
                parts = urlsplit(url)
                path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
                path = quote(path, safe="/%?=&:;,+@!$'()*~#[]")  # Köln -> K%C3%B6ln
                conn.request("GET", path, headers={"User-Agent": AGENT, "Accept-Encoding": "gzip"})
                res = conn.getresponse()
                if res.status in (301, 302, 303, 307, 308) and res.headers.get("Location"):
                    url = urljoin(url, res.headers["Location"])
                    continue
                if res.status >= 400:
                    raise ConnectionError(f"status {res.status}")
                return url, self._read(res), res.headers
            finally:
                conn.close()
        raise ValueError("too many redirects")


def make_fetcher(guard: Guard) -> Any:
    from weasyprint.urls import URLFetcher, URLFetcherResponse

    class Fetcher(URLFetcher):  # type: ignore[misc]
        def fetch(self, url: str, headers: Any = None) -> Any:
            if url.lower().startswith("data:"):
                return super().fetch(url, headers)
            final, body, got = guard.get(url)  # refuses file:, ftp: and anything else
            return URLFetcherResponse(final, body, {"Content-Type": got.get("Content-Type", "")})

    return Fetcher(allowed_protocols=("data",))


def main(job: dict[str, Any]) -> int:
    from weasyprint import CSS, HTML

    guard = Guard()
    base_url, encoding = None, None
    if job.get("url"):
        try:
            base_url, source, headers = guard.get(job["url"])
        except ForbiddenURL:
            return FORBIDDEN
        except (OSError, ValueError, http.client.HTTPException, zlib.error):
            return UNREACHABLE
        encoding = headers.get_content_charset()
        if headers.get_content_type() not in ("text/html", "application/xhtml+xml"):
            return UNREACHABLE
    else:
        source = Path(job["src"]).read_bytes()
    fetcher = make_fetcher(guard)
    size = f"{job['pageSize']}{' landscape' if job['landscape'] else ''}"
    # low priority on purpose: a page that sets its own @page size keeps it
    page_css = CSS(string=f"@page {{ size: {size}; margin: 15mm }}", url_fetcher=fetcher)
    html = HTML(string=source, base_url=base_url, encoding=encoding, url_fetcher=fetcher, media_type=job["media"])
    html.write_pdf(job["dst"], stylesheets=[page_css], presentational_hints=True)
    return 0


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as fh:
        spec = json.load(fh)
    raise SystemExit(main(spec))
