"""Fixed-window rate limiter keyed by a salted hash of the client IP (IPs are never stored)."""

from __future__ import annotations

import hashlib
import secrets
import threading
import time


class RateLimiter:
    def __init__(self, per_minute: int) -> None:
        self.per_minute = per_minute
        self._salt = secrets.token_bytes(16)  # rotates on restart; no long-term IP correlation
        self._hits: dict[str, tuple[int, int]] = {}
        self._lock = threading.Lock()

    def _key(self, ip: str) -> str:
        return hashlib.sha256(self._salt + ip.encode()).hexdigest()[:24]

    def hit(self, ip: str) -> tuple[bool, int, int]:
        """Returns (allowed, remaining, seconds_until_reset)."""
        window = int(time.time() // 60)
        key = self._key(ip)
        with self._lock:
            w, n = self._hits.get(key, (window, 0))
            if w != window:
                w, n = window, 0
            n += 1
            self._hits[key] = (w, n)
            if len(self._hits) > 50_000:  # bound memory
                self._hits = {k: v for k, v in self._hits.items() if v[0] == window}
        reset = 60 - int(time.time() % 60)
        return n <= self.per_minute, max(0, self.per_minute - n), reset
