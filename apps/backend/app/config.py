"""Runtime configuration (12-factor). Every field maps to a QUIRE_* env var; see .env.example."""

import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="QUIRE_", env_file=".env", extra="ignore")

    env: str = "dev"
    secret_key: str = "dev-insecure-change-me"  # noqa: S105 - dev default; prod must set QUIRE_SECRET_KEY
    data_dir: Path = Path("./data/jobs")
    job_ttl_minutes: int = 60
    max_file_mb: int = 100
    max_job_mb: int = 300
    max_pages_heavy: int = 500
    allow_copyleft: bool = True
    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]  # comma-separated, or a JSON list
    # Header in which the hosting provider puts the visitor's address, replacing what the visitor sent.
    # Empty: the last X-Forwarded-For entry is used.
    client_ip_header: str = ""
    inline_jobs: bool = True  # run jobs in the API process (Render free: no separate workers)
    inline_concurrency: int = 1
    max_active_jobs: int = 20  # queue cap -> 503 QUEUE_FULL
    rate_limit_per_minute: int = 30  # job creations per client IP
    max_files_per_job: int = 20

    valkey_url: str = "redis://localhost:6379/0"
    database_url: str = "postgresql+psycopg://quire:quire@localhost:5432/quire"

    llm_base_url: str = "http://localhost:11434/v1"
    llm_model: str = ""  # empty = AI features use non-LLM fallbacks
    embed_model: str = "nomic-embed-text"
    embed_dim: int = 768
    rag_session_ttl_hours: int = 24
    guard_mask_pii_in_answers: bool = False
    metrics_token: str = ""  # empty = /metrics is off

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _origins(cls, value: Any) -> Any:
        if isinstance(value, str):
            text = value.strip()
            value = json.loads(text) if text.startswith("[") else text.split(",")
        # browsers send an origin without a slash at the end
        return [o for o in (str(v).strip().rstrip("/") for v in value) if o]

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_model)


@lru_cache
def get_settings() -> Settings:
    return Settings()
