"""Minimal client for a local OpenAI-compatible LLM server (Ollama by default).

No paid APIs: the base URL points at a model running on our own hardware.
The ``LLMClient`` protocol lets tests inject a fake.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any, Protocol, TypedDict

import httpx


class ChatMessage(TypedDict):
    role: str
    content: str


class LLMError(RuntimeError):
    pass


class LLMClient(Protocol):
    def chat(self, messages: list[ChatMessage], *, json_mode: bool = False, temperature: float = 0.1) -> str: ...
    def stream(self, messages: list[ChatMessage], *, temperature: float = 0.1) -> Iterator[str]: ...
    def embed(self, texts: list[str]) -> list[list[float]]: ...


class OllamaClient:
    def __init__(self, base_url: str, model: str, embed_model: str, timeout: float = 120.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.embed_model = embed_model
        self._http = httpx.Client(timeout=timeout)

    def _post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            r = self._http.post(f"{self.base_url}{path}", json=payload)
            r.raise_for_status()
            return r.json()  # type: ignore[no-any-return]
        except (httpx.HTTPError, ValueError) as e:
            raise LLMError(f"LLM request failed: {e.__class__.__name__}") from e

    def chat(self, messages: list[ChatMessage], *, json_mode: bool = False, temperature: float = 0.1) -> str:
        payload: dict[str, Any] = {"model": self.model, "messages": messages, "temperature": temperature}
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        data = self._post("/chat/completions", payload)
        return str(data["choices"][0]["message"]["content"])

    def stream(self, messages: list[ChatMessage], *, temperature: float = 0.1) -> Iterator[str]:
        payload = {"model": self.model, "messages": messages, "temperature": temperature, "stream": True}
        try:
            with self._http.stream("POST", f"{self.base_url}/chat/completions", json=payload) as r:
                r.raise_for_status()
                for line in r.iter_lines():
                    if not line.startswith("data: ") or line == "data: [DONE]":
                        continue
                    delta = json.loads(line[6:])["choices"][0]["delta"].get("content")
                    if delta:
                        yield delta
        except httpx.HTTPError as e:
            raise LLMError(f"LLM stream failed: {e.__class__.__name__}") from e

    def embed(self, texts: list[str]) -> list[list[float]]:
        data = self._post("/embeddings", {"model": self.embed_model, "input": texts})
        return [item["embedding"] for item in sorted(data["data"], key=lambda d: d["index"])]
