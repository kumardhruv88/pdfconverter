# apps/backend

Python 3.12 backend: FastAPI API, Celery workers (Phase 1), PDF engines and the agentic layer.

```
app/
  main.py          FastAPI app (registry, workflow validation, agent plan, Smart Inbox)
  config.py        QUIRE_* settings
  registry.py      loads packages/tool-registry/tools.json
  workflow.py      workflow model + type-chain validator
  agent/           inspector, rules planner, guarded LLM planner
  guardrails/      injection, PII, plan, grounding/citation/leak guards
  rag/             chunking, hybrid retrieval (RRF), cited answers
  llm/             local OpenAI-compatible client (Ollama)
  mcp_server/      Quire as an MCP server
  engines/         (Phase 1) engine adapters: qpdf, Ghostscript, LibreOffice, OCRmyPDF…
migrations/        SQL (pgvector RAG schema)
tests/             pytest: no services needed for the pure modules
```

## Run
```bash
uv sync --extra dev          # or: pip install -e ".[dev]"
uv run pytest -q
uv run fastapi dev app/main.py
uv run python -m app.mcp_server          # MCP over stdio (add --http for streamable HTTP)
```
