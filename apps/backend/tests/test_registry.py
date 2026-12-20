from app.registry import load_registry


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
