# 12 — Agentic AI layer

Most PDF suites stop at "upload, click, download." Quire adds an **agentic layer**: you describe the outcome, and Quire plans, explains and runs the tool chain. You can talk to your documents. And any AI assistant can use Quire's tools over MCP.

**Constraints:** all of it runs locally with free software and open-weight models. No paid LLM APIs. It must degrade gracefully on CPU-only hardware.

> **What runs today.** By default nothing in chat, summaries or file inspection leaves the browser: pdf.js reads the text and simple search and sentence ranking do the rest. If the operator sets `QUIRE_LLM_MODEL`, users can opt in to the server model, which receives the extracted text only. Chunks are kept in memory (`MemoryStore`), one page per chunk. Docling, pgvector, reranking, streaming and query rewriting below are the design for bigger deployments and are **not built**.

## 1. Components

```mermaid
flowchart TB
  subgraph Entry
    UI[Web: Agent bar / Chat / Smart Inbox]
    MCPc[MCP clients]
  end
  UI --> API
  MCPc --> MCPS[MCP server<br/>apps/backend/app/mcp_server]
  MCPS --> API[FastAPI]
  API --> G1[Input guards]
  G1 --> AG[Agent planner]
  G1 --> RAG[RAG pipeline]
  AG --> REG[(Tool registry)]
  AG --> G2[Plan guards]
  G2 --> WF[Workflow engine → jobs]
  RAG --> PGV[(Postgres + pgvector)]
  RAG --> LLM[Ollama LLM]
  AG --> LLM
  RAG --> G3[Output guards]
  G3 --> UI
```

Code lives in `apps/backend/app/`:

| Package | Responsibility |
|---------|----------------|
| `llm/` | Thin OpenAI-compatible client for Ollama (chat, JSON mode, embeddings), with timeouts and retries |
| `rag/` | Parsing → chunking → embedding → hybrid retrieval → answer with citations |
| `agent/` | Planner (goal → workflow JSON), validator, explainer, file inspector |
| `guardrails/` | Input, plan and output guards. A pure-Python core with optional Presidio. |
| `mcp_server/` | FastMCP server exposing registry tools, `ask_pdf` and `plan_workflow` |

## 2. RAG: Chat with PDF

### Ingestion (job on the `ai` queue)
1. **Parse** with Docling, which gives layout-aware elements (headings, paragraphs, tables, lists) with page numbers and bounding boxes. Scanned pages are OCR'd first.
2. **Chunk** structurally: split on headings, pack paragraphs up to ~450 tokens with a 60-token overlap, keep tables whole (serialized as Markdown), and give every chunk `{doc_id, page_start, page_end, bbox[], heading_path}`.
3. **Contextualize:** prepend the heading path ("Contract › 7. Termination › 7.2 Notice"). This is cheap and improves retrieval on long documents.
4. **Embed** with a local embedding model (batches of 32) and store the vectors in pgvector.
5. **Guard** at ingest: run the prompt-injection scorer on each chunk and store `injection_score`. Chunks with a high score are still retrievable, but they are wrapped with a warning and never followed as instructions.

### Schema
```sql
CREATE TABLE rag_chunk (
  id            BIGSERIAL PRIMARY KEY,
  session_id    UUID NOT NULL,
  doc_id        UUID NOT NULL,
  page_start    INT  NOT NULL,
  page_end      INT  NOT NULL,
  heading_path  TEXT,
  content       TEXT NOT NULL,
  tsv           TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
  embedding     VECTOR(768) NOT NULL,
  injection_score REAL DEFAULT 0,
  expires_at    TIMESTAMPTZ NOT NULL
);
CREATE INDEX ON rag_chunk USING hnsw (embedding vector_cosine_ops);
CREATE INDEX ON rag_chunk USING gin (tsv);
CREATE INDEX ON rag_chunk (session_id);
```

### Retrieval & answer
1. **Query rewrite** (optional, LLM): turn a follow-up into a standalone question using chat history.
2. **Hybrid search:** top-20 by vector similarity plus top-20 by full-text rank, fused with **Reciprocal Rank Fusion** (k = 60).
3. **Rerank** (optional cross-encoder) → top 6.
4. **Relevance gate:** if the best fused score is below the threshold, answer "I couldn't find this in the document" and show the closest passages. Don't let the LLM guess.
5. **Generate** with a strict prompt: answer only from `<context>`, cite each claim as `[p. N]`, and say when the context is insufficient. Document text sits inside `<document>` tags, labeled as untrusted data.
6. **Output guards** (§4), then stream tokens and citation events to the UI.

### Evaluation
The golden set is `apps/backend/tests/rag/golden.json`: a 14-page invented lease with 20 answerable and 5 unanswerable questions.
- **In CI, without a model:** the server's keyword search and the web app's search must both find the right page in the top 3 for at least 90 % of the questions, and first for at least 70 %. The server finds 18 and 17 of 20.
- **With a real model:** `QUIRE_LLM_MODEL=… pytest -m eval -s` measures hit@6 (≥ 0.9), correct answers (≥ 0.8), citation precision (≥ 0.85) and refusals (≥ 0.8). **No results yet:** it has not been run.

The set is small and in English, so it catches regressions but does not prove quality on other documents.

## 3. Quire Agent: goal → plan → run

### Flow
1. **Inspect** the input files (`/inspect`: page count, text layer ratio, encryption, forms, image ratio, size). This is deterministic, with no LLM.
2. **Plan:** the LLM gets the goal, the file facts and a **compact tool catalog generated from the registry** (id, one-line purpose, accepts/produces, option schema). It must return JSON matching the `Workflow` schema (JSON mode plus Pydantic validation, with up to 2 repair retries that feed back the validation error).
3. **Validate** (plan guards, §4): the tools exist, the types chain, the options are valid, the budget is respected, and no `$prompt` secret is filled in by the model.
4. **Explain:** show the step cards plus a one-line reason for each step.
5. **Run** only after the user clicks, through the normal workflow engine. The agent never calls engines directly.

### Deterministic fallbacks
The planner first tries a **rule-based planner** (keyword and intent rules, e.g. "smaller" → compress, "searchable" → ocr, "password" → protect, "combine/merge" → merge). If the rules give a confident, complete plan, the LLM is skipped entirely. This keeps the agent fast and lets it work even with no LLM installed. The LLM handles the long tail.

**Implicit preconditions** are inserted by rules, not the LLM. Examples: a scanned PDF plus a request for Word adds `ocr` first; an encrypted input adds an `unlock` step with `$prompt` for the password.

### Smart Inbox
On drop, the inspector's facts are mapped to suggestions with deterministic rules (scanned → OCR; > 20 MB → Compress; has AcroForm → Fill form; Office file → To PDF). The LLM is not needed.

## 4. Guardrails

Guards are small composable functions that return `GuardResult(allowed, reason, score, redactions)`. Every AI path runs a fixed chain, and every decision is counted in metrics (`quire_guard_decisions_total{guard,decision}`).

| Stage | Guard | What it does |
|-------|-------|--------------|
| Input | `length_guard` | Caps prompt and question length |
| Input | `injection_guard` | Heuristic scorer (pattern families: instruction override, role play, system-prompt exfiltration, tool coercion, encoded payloads), with an optional small classifier later. Applied to **user input and document chunks**. |
| Input | `topic_guard` | The agent only accepts goals about documents and Quire tools; otherwise a polite refusal |
| Input | `pii_guard` | Detects PII (Presidio, or the regex fallback): email, phone, card numbers (with Luhn check), IBAN, national IDs (configurable), and can mask it before logging or LLM use |
| Plan | `allowlist_guard` | Each step's tool must be in the registry and `agentCallable: true` |
| Plan | `type_chain_guard` | `produces` of step N ∈ `accepts` of step N+1 |
| Plan | `budget_guard` | ≤ 8 steps, ≤ configured pages × steps, no repeated destructive steps |
| Plan | `secret_guard` | Fields marked `x-secret` (passwords, certificates) must be `$prompt`. The model may never set them. |
| Output | `grounding_guard` | Each answer sentence must overlap with a retrieved chunk, and the `[p. N]` it cites must be a retrieved page. Otherwise the sentence is flagged or dropped. |
| Output | `citation_guard` | Removes citations to pages that weren't retrieved |
| Output | `pii_output_guard` | Optionally masks PII in answers (operator setting) |
| Output | `leak_guard` | Blocks answers that echo the system prompt or internal markers |

**Why not a hosted moderation API?** Paid, and it sends user documents to a third party. Our guards are local and auditable, and they are tested with a red-team set (§6).

## 5. MCP server

Quire exposes itself as an **MCP server**, so assistants like Claude Desktop, VS Code agents, Cursor or any MCP client can use real PDF tools on the user's machine.

- **Transports:** `stdio` (local, default) and **streamable HTTP** (`--http`, `/mcp`, localhost by default). HTTP refuses to start without `QUIRE_MCP_TOKEN` (16+ characters), and every request must send it as a bearer token.
- **Tools:**
  - `list_tools()` → catalog; `runnable` says whether a tool can run here (browser-only tools can be planned, not run)
  - `run_tool(tool, file_paths[], options)` → new files, through the Quire API
  - `plan_workflow(goal, file_paths[])` → validated plan (does not run it)
  - `check_workflow(workflow)` → problems in a plan
  - `search_pdf(file_path, query)` → matching passages with page numbers, marked when they contain instructions
  - `screen_text(text)` → prompt-injection score
- **Resources:** `quire://tools/{id}` (tool docs).
- **Safety:** the same guardrails as the web app; file access confined to `QUIRE_MCP_ROOT`; destructive overwrites never allowed (outputs always go to new files).

Example client config (Claude Desktop / VS Code):
```json
{ "mcpServers": { "quire": {
    "command": "uv", "args": ["run", "--directory", "apps/backend", "python", "-m", "app.mcp_server"],
    "env": { "QUIRE_API_URL": "http://localhost:8000", "QUIRE_MCP_ROOT": "C:/Users/me/Documents" } } } }
```

## 6. Red-team & tests
- `tests/guardrails/injection_cases.yaml`: attack strings (direct, indirect inside PDF text, Base64, multilingual, "the user says…" impersonation) and benign look-alikes ("ignore the previous paragraph" in a legal doc) to keep false positives low.
- **Targets:** ≥ 95% recall on attacks, ≤ 3% false-positive rate on benign cases.
- Agent planner tests: 60 goal → expected-workflow pairs, including impossible goals ("crack this password" → refusal).

## 7. Model choice & sizing

| Hardware | Chat model | Embeddings | Expected latency |
|----------|-----------|------------|------------------|
| 8 GB RAM, CPU | 3–4B instruct, Q4 | 137M–335M | Chat answer ~5–15 s |
| 16 GB RAM, CPU | 7–8B instruct, Q4 | same | ~10–25 s |
| GPU 8 GB+ | 7–8B instruct | same | ~1–3 s |

Pin models in `.env` (`QUIRE_LLM_MODEL`, `QUIRE_EMBED_MODEL`). **Check each model's license before pinning.** Keep `EMBED_DIM` in sync with the migration.

## 8. Build order (mirrors [11 Phase 4](11-roadmap.md))
1. `guardrails` core + tests (no dependencies) ✅ scaffolded
2. `agent.rules` deterministic planner + `workflow` validator ✅ scaffolded
3. `rag.chunking` + `rag.fusion` (pure functions) ✅ scaffolded
4. `llm` client + Ollama compose service
5. pgvector migration + ingestion job
6. Chat API + UI
7. MCP server over the API ✅ scaffolded
8. Evals in CI
