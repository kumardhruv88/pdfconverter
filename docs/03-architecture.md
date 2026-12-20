# 03 — Architecture

## 1. System context

```mermaid
flowchart LR
  U[User browser] -->|static pages + JS| CDN[Static host / Caddy]
  U -->|client tools: pdf-lib, pdf.js in Web Workers| U
  U -->|HTTPS /api| API[FastAPI API]
  AI[MCP clients<br/>Claude Desktop, VS Code, Cursor] -->|MCP stdio / streamable HTTP| MCP[Quire MCP server]
  MCP --> API
  API --> Q[(Valkey<br/>queue + rate limits)]
  API --> DB[(PostgreSQL + pgvector)]
  API --> FS[(Job volume<br/>/data/jobs, 1h TTL)]
  Q --> W1[Worker: pdf<br/>qpdf, Ghostscript, PyMuPDF]
  Q --> W2[Worker: office<br/>unoserver/LibreOffice]
  Q --> W3[Worker: ocr<br/>OCRmyPDF + Tesseract]
  Q --> W4[Worker: ai<br/>RAG, summarize, translate, agent]
  W4 --> OL[Ollama<br/>local LLM + embeddings]
  W4 --> DB
  W1 & W2 & W3 & W4 --> FS
  Q --> R[Renderer: Playwright Chromium<br/>HTML→PDF, egress-only network]
```

## 2. The tool registry: the central idea

`packages/tool-registry/tools.json` declares every tool once:

```jsonc
{
  "id": "compress",
  "category": "optimize",
  "runtime": "server",          // client | server | hybrid
  "queue": "pdf",               // which worker pool runs it
  "accepts": ["application/pdf"],
  "produces": "application/pdf",
  "multiFile": "batch",         // none | ordered | batch
  "options": { ... JSON Schema ... },
  "phase": 1
}
```

The registry is consumed by:

| Consumer | Use |
|----------|-----|
| Web app | Generates tool pages, routes, the file→tool suggestion map, and option forms |
| API | Validates `options` against the JSON Schema before queueing |
| Worker | Maps `id` to an engine handler (`apps/backend/app/engines/<id>.py`) |
| Workflow engine | Checks that step N's `produces` matches step N+1's `accepts` |
| MCP server | Auto-generates one MCP tool per registry entry |
| Agent | The planner's tool catalog. The agent can only call what the registry declares. |

**Adding a tool means one registry entry plus one handler (client or server) plus tests.** Nothing else.

## 3. Client-side engine (`packages/pdf-client`)

- Runs inside a **Web Worker** so the UI never freezes. It is used through Comlink (MIT).
- It uses **pdf-lib** for structure changes (merge, split, rotate, crop, page numbers, watermark, form fill, image→PDF, flattening annotations) and **pdf.js** for rendering thumbnails and previews and for text extraction (Compare).
- Interface: `run(toolId, files: ArrayBuffer[], options) → AsyncIterable<Progress | Result>`. The server-side job API is shaped the same way, so the UI doesn't care where a tool runs.
- Files stay in memory and are released after download. Nothing is persisted.

## 4. Server job lifecycle

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant V as Valkey
  participant W as Worker
  participant S as /data/jobs
  B->>A: POST /v1/jobs (multipart: files, tool, options)
  A->>A: validate size, MIME (magic bytes), options schema, rate limit
  A->>S: write inputs to /data/jobs/{id}/in/
  A->>V: enqueue {id, tool} on queue "pdf"
  A-->>B: 202 {job_id, status: queued, position}
  W->>V: pop
  W->>S: read inputs, run engine in sandbox (timeout, no network)
  W->>V: publish progress events
  B->>A: GET /v1/jobs/{id}/events (SSE)
  A-->>B: progress… done {artifacts}
  B->>A: GET /v1/jobs/{id}/artifacts/{name}
  Note over S: janitor deletes job dir at completed_at + 60 min
```

**Job states:** `queued → running → succeeded | failed | expired`. Job metadata (no file content) lives in Valkey with a TTL. For signed-in users, a metadata row is also written to Postgres history.

**Queues and pools** are separate so a slow LibreOffice job can't block a 1-second rotate:

| Queue | Concurrency (4 vCPU box) | Timeout | Tools |
|-------|--------------------------|---------|-------|
| `pdf` | 4 | 120 s | compress, repair, protect, unlock, redact, pdfa, pdf-to-jpg fallback |
| `office` | 2 (one unoserver each) | 180 s | *-to-pdf, pdf-to-word/ppt/excel |
| `ocr` | 2 | 600 s | ocr, scanned-input preprocessing |
| `render` | 2 | 60 s | html-to-pdf |
| `ai` | 1 | 900 s | summarize, translate, rag-index, agent |

## 5. Engine adapters

```python
class Engine(Protocol):
    id: str
    license: str            # "MIT", "AGPL-3.0", … shown on /licenses
    def available(self) -> bool: ...
    def run(self, ctx: JobContext, inputs: list[Path], options: dict) -> list[Path]: ...
```

Each tool handler holds an **ordered list of engines** and uses the first available one. For example, `repair = [QpdfRepair, GhostscriptRepair, MuPdfClean]`. This gives us:

- fallbacks when one engine fails on a file;
- a **permissive-only build** (set `QUIRE_ALLOW_COPYLEFT=false`, which drops AGPL/GPL engines);
- side-by-side fidelity benchmarks.

## 6. Workflows

A workflow is a JSON document:

```json
{ "name": "Scan cleanup", "steps": [
  { "tool": "ocr", "options": { "lang": "eng" } },
  { "tool": "compress", "options": { "level": "recommended" } },
  { "tool": "protect", "options": { "password": "$prompt" } } ] }
```

- **Validation:** types must chain (`produces` → `accepts`), and options are validated per step. `$prompt` marks a value asked for at run time, which is never stored (e.g. passwords).
- **Execution:** the browser orchestrator runs client steps locally and server steps as jobs, passing the artifact along. An all-server workflow runs as one chained job on the worker (no round-trips).
- The same workflow format is what the **Quire Agent** produces ([12](12-agentic-ai.md)), and what MCP's `run_workflow` accepts.

## 7. Agentic subsystem (summary, details in [12](12-agentic-ai.md))

```mermaid
flowchart LR
  In[User goal / question / MCP call] --> GI[Input guardrails]
  GI --> P[Planner<br/>local LLM + tool registry]
  P --> GP[Plan guardrails<br/>allow-list, budget, type-check]
  GP --> X[Executor<br/>workflow engine]
  In --> RAG[Retriever<br/>pgvector hybrid search]
  RAG --> GEN[Answer generator]
  GEN --> GO[Output guardrails<br/>grounding, PII, citations]
  X --> Out[Artifacts]
  GO --> Out2[Cited answer]
```

## 8. Data stores

| Store | Holds | Retention |
|-------|-------|-----------|
| `/data/jobs` volume | Inputs and outputs of server jobs | ≤ 60 min after completion |
| Valkey | Queue, job status, progress pub/sub, rate-limit counters | TTL 2 h |
| PostgreSQL | Users, saved workflows, job history (metadata only), **RAG chunks + embeddings** (only while a chat session is alive, default 24 h, or until the user deletes it) | Per table |
| Ollama models volume | Model weights | Persistent |

## 9. Cross-cutting concerns

- **Observability:** structured JSON logs (structlog) with `job_id` and `tool` and **never file names or content**. Prometheus metrics (`quire_jobs_total{tool,status}`, durations, queue depth). OpenTelemetry traces are optional.
- **Config:** 12-factor env vars, parsed by `pydantic-settings`. See `.env.example`.
- **Errors:** every failure maps to a stable error code (`PDF_ENCRYPTED`, `PDF_CORRUPT`, `TOO_MANY_PAGES`…) that the UI turns into human copy.
- **i18n:** next-intl message catalogs. The API returns codes, never sentences.
