# 06 — API specification

Base path `/api/v1`. JSON unless noted. FastAPI serves an always-current OpenAPI document at `/api/v1/openapi.json`, and that document is the contract. This page is the human summary.

## Conventions
- **Auth:** optional. A session cookie `quire_session` (httpOnly, Secure, SameSite=Lax) is set by `/auth/*`. Anonymous requests are limited by IP.
- **Idempotency:** `POST /jobs` accepts an `Idempotency-Key` header (stored for 10 min).
- **Errors:** every failure uses this shape:
  ```json
  { "error": { "code": "PDF_ENCRYPTED", "message": "dev-facing text", "details": {} } }
  ```
- **Rate-limit headers:** `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`.

## Tools

| Method | Path | Description |
|--------|------|-------------|
| GET | `/tools` | Registry (public subset of `tools.json`) plus `available`: whether this server can run the tool (client tools are always available) |
| GET | `/tools/{id}` | One tool, including its options JSON Schema |

## Jobs

### `POST /jobs` — create a job
`multipart/form-data`:

| Field | Type | Notes |
|-------|------|-------|
| `tool` | string | Registry id |
| `options` | JSON string | Validated against the tool schema |
| `files` | file[] | Order matters for ordered tools |
| `source_url` | string? | Instead of `files`. Fetched by the server with the SSRF guard. |

**202** response:
```json
{ "job_id": "j_0193…", "job_token": "<256-bit secret, shown once>", "status": "queued", "queue_position": 3,
  "links": { "self": "/api/v1/jobs/j_0193…", "events": "/api/v1/jobs/j_0193…/events" } }
```
Every later call needs the token, either as an `X-Job-Token` header or as `?t=` (EventSource can't send headers). A wrong or missing token returns **404**, so job existence isn't leaked.

**Validation order:** before the upload is read: rate limit → queue cap, uploads in progress, free disk space → size (declared, then counted as it arrives). After it: tool exists and has a server engine → options schema → file count → size per file → magic-byte type check (zip-bomb guard for Office files) → PDF preflight in a child process (encrypted? page count?).

**Execution:** on Render free (`QUIRE_INLINE_JOBS=true`), jobs run in a thread pool inside the API process (`QUIRE_INLINE_CONCURRENCY`, default 1). The store is in memory, so a restart forgets jobs, and the janitor removes their orphaned files after 2 h. Passwords in `options` are dropped from memory as soon as the engine finishes. Each job has one time limit for all its files and fallback engines (5 min for PDF tools, 10 for Office, 20 for OCR). `DELETE /jobs/{id}` also stops a job that is waiting or running.

**Locked input:** there is no password field. The web app unlocks files in the browser and uploads the plain copy; other clients run the `unlock` tool first.

### `GET /jobs/{id}`
```json
{ "job_id": "…", "tool": "compress", "status": "succeeded",
  "progress": 1.0, "created_at": "…", "completed_at": "…", "expires_at": "…",
  "artifacts": [ { "name": "report_compressed.pdf", "size": 812345,
                   "mime": "application/pdf", "url": "/api/v1/jobs/…/artifacts/report_compressed.pdf" } ],
  "meta": { "input_size": 4123456, "output_size": 812345, "engine": "ghostscript-compress" } }
```

### `GET /jobs/{id}/events` — Server-Sent Events
Events: `progress {pct, stage}`, `succeeded {artifacts}`, `failed {code}`.

### `GET /jobs/{id}/artifacts/{name}` — download
Sent with `Content-Disposition: attachment`. A **job capability token** is required: `?t=` or the `X-Job-Token` header, issued in the 202 response. Job ids alone are not secret.

### `DELETE /jobs/{id}` — delete now
Removes the job's files immediately (204). The web app calls this automatically right after it downloads the results into the browser.

## Scan relay (phone to desktop)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/scan/sessions` | → `{id, add_token, read_token, expires_in}` |
| POST | `/scan/sessions/{id}/pages` | Encrypted bytes as the body, `X-Scan-Token: add_token` → `{page}` |
| GET | `/scan/sessions/{id}/next?after=n` | `X-Scan-Token: read_token`. Waits up to 20 s for page n+1: 200 with `X-Page-Number`, or 204. Pages up to n are deleted |
| DELETE | `/scan/sessions/{id}` | Ends the session |

In memory only: 10 minutes, 50 pages, 6 MB per page, 48 MB for the whole server.

## Workflows (signed in) — not built

Today workflows live in the browser, with export and import as a JSON file.

| Method | Path | Description |
|--------|------|-------------|
| GET/POST | `/workflows` | List / create |
| GET/PUT/DELETE | `/workflows/{id}` | |
| POST | `/workflows/validate` | Type-check a workflow without saving (also used by the agent) |
| POST | `/workflows/{id}/run` | Multipart files + `prompts` (values for `$prompt` fields) → a chained job |

## Agentic endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/agent/plan` | `{goal, files}` (facts, no names) → `{plan, source, warnings, refusal}`. **Never runs anything.** The browser runs the plan after a click, step by step. |
| POST | `/inspect/suggest` | File facts → suggested tools |
| GET | `/ai/status` | `{llm: bool}`: does this server have a model? Without one, the routes below answer `ENGINE_UNAVAILABLE` and the web app works on the device. |
| POST | `/ai/summarize` | `{pages: [text], length}` → `{lines}`, each with `[p. N]` |
| POST | `/ai/sessions` | `{pages: [text]}` → `{session_id, session_token}`. Kept in memory for `QUIRE_RAG_SESSION_TTL_HOURS`, at most 20 at once |
| POST | `/ai/sessions/{id}/ask` | `{question}` + `X-Session-Token` → `{text, found, pages, sources, notes}` |
| DELETE | `/ai/sessions/{id}` | Drops the text and embeddings immediately |

Limits: 500 pages and 1.5 million characters. Saved workflows live in the browser's local storage, not on the server.

## Auth

`POST /auth/signup`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`. Email verification and password reset only work if the operator configures SMTP. Otherwise accounts are created active.

## Ops

`GET /healthz` (liveness), `GET /readyz` (Valkey, Postgres and the engines are reachable), `GET /metrics` (guard decisions in Prometheus format; 404 unless `QUIRE_METRICS_TOKEN` is set and sent as a bearer token).

## Error codes

| Code | HTTP | Meaning |
|------|------|---------|
| `VALIDATION_ERROR` | 422 | Options or fields invalid |
| `UNSUPPORTED_TYPE` | 415 | Magic bytes are not an accepted type |
| `FILE_TOO_LARGE` | 413 | Over the per-file or per-job limit |
| `TOO_MANY_PAGES` | 422 | Over the page limit for the tool |
| `PDF_ENCRYPTED` | 422 | Password needed |
| `WRONG_PASSWORD` | 422 | |
| `LANGUAGE_UNAVAILABLE` | 500 | An OCR language isn't installed on this server |
| `NO_TEXT` | 500 | A conversion found no text in the PDF |
| `PDFA_FAILED` | 500 | The file can't be made to conform to the requested PDF/A level |
| `NOTHING_TO_REDACT` | 500 | None of the terms, patterns or boxes matched |
| `REDACTION_INCOMPLETE` | 500 | The self-check still found a term, so no file is returned |
| `OCR_REQUIRED` | 500 | Scanned input, but this server has no OCR |
| `PDF_CORRUPT` | 422 | Cannot be parsed. Suggest Repair. |
| `ENGINE_TIMEOUT` | 504 | |
| `ENGINE_FAILED` | 500 | |
| `RATE_LIMITED` | 429 | |
| `QUEUE_FULL` | 503 | Includes `Retry-After` |
| `JOB_EXPIRED` | 410 | Files were already deleted |
| `GUARDRAIL_BLOCKED` | 422 | An AI request was blocked; `details.reason` |
| `URL_FORBIDDEN` | 422, or a failed job | SSRF guard rejected the URL |
| `URL_UNREACHABLE` | failed job | The page did not load, or is not HTML |
| `TRANSLATION_FAILED` | failed job | The model's output failed the checks for too much of the text |
| `ENGINE_UNAVAILABLE` | 503, or a failed job | The tool's engine isn't installed on this server |
| `NO_IMAGES` | 500 | PDF to JPG (extract mode) found no embedded images |
