"""Celery app. Queues come from the registry (`queue` field); see docs/03 §4.

celery -A app.worker worker -Q pdf -c 4 --max-tasks-per-child 50
"""

from __future__ import annotations

from celery import Celery

from app.config import get_settings
from app.registry import load_registry

settings = get_settings()
celery = Celery("quire", broker=settings.valkey_url, backend=settings.valkey_url)

TIME_LIMITS = {"pdf": 120, "office": 180, "ocr": 600, "render": 60, "ai": 900}

celery.conf.update(
    task_acks_late=True,  # a crashed worker's job is retried, not lost
    worker_prefetch_multiplier=1,  # long jobs: don't hoard
    worker_max_tasks_per_child=50,  # recycle processes (leaks, exploit blast radius)
    task_serializer="json",
    accept_content=["json"],
    result_expires=2 * 3600,
    task_routes={f"quire.tool.{t.id}": {"queue": t.queue} for t in load_registry().tools.values() if t.queue},
    task_annotations={
        f"quire.tool.{t.id}": {"time_limit": TIME_LIMITS[t.queue], "soft_time_limit": TIME_LIMITS[t.queue] - 10}
        for t in load_registry().tools.values()
        if t.queue
    },
)
