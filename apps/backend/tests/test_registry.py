from pathlib import Path

import pytest

from app.registry import load_registry, registry_path


def test_registry_loads_all_tools() -> None:
    reg = load_registry()
    assert len(reg.tools) >= 31
    assert reg.get("compress") is not None


def test_secret_fields_detected() -> None:
    reg = load_registry()
    assert reg.get("protect").secret_fields == {"password"}  # type: ignore[union-attr]


def test_agent_catalog_excludes_non_agent_tools() -> None:
    ids = {t["id"] for t in load_registry().catalog_for_agent()}
    assert "compress" in ids
    assert "edit" not in ids  # interactive-only tool


def test_mime_mapping() -> None:
    assert load_registry().types_for_mime("application/pdf") == {"pdf"}


def test_registry_path_works_in_a_shallow_folder(monkeypatch: pytest.MonkeyPatch) -> None:
    """In the Docker image the module is /app/app/registry.py, with no monorepo above it."""
    shallow = Path("/no-such-dir/registry.py")
    monkeypatch.setenv("QUIRE_REGISTRY_PATH", "/packages/tools.json")
    assert registry_path(shallow) == Path("/packages/tools.json")
    monkeypatch.delenv("QUIRE_REGISTRY_PATH")
    with pytest.raises(FileNotFoundError, match="QUIRE_REGISTRY_PATH"):
        registry_path(shallow)
