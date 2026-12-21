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

**Validation order:** rate limit → tool exists and has a server engine → options schema → file count → queue cap → streamed upload with size limits → magic-byte type check (zip-bomb guard for Office files) → PDF preflight (encrypted? page count?).

**Execution:** on Render free (`QUIRE_INLINE_JOBS=true`), jobs run in a thread pool inside the API process (`QUIRE_INLINE_CONCURRENCY`, default 1). The store is in memory, so a restart forgets jobs, and the janitor removes their orphaned files after 2 h. Passwords in `options` are dropped from memory as soon as the engine finishes.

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

## Workflows (signed in)

| Method | Path | Description |
|--------|------|-------------|
| GET/POST | `/workflows` | List / create |
| GET/PUT/DELETE | `/workflows/{id}` | |
| POST | `/workflows/validate` | Type-check a workflow without saving (also used by the agent) |
| POST | `/workflows/{id}/run` | Multipart files + `prompts` (values for `$prompt` fields) → a chained job |

## Agentic endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/agent/plan` | `{goal, files_meta}` → `{plan: Workflow, rationale, warnings}`. **Never runs anything.** |
| POST | `/agent/run` | `{plan_id}` + files → job (the user must have seen the plan) |
| POST | `/inspect` | file → `{pages, has_text, encrypted, has_forms, scanned_ratio, size, suggestions[]}` |
| POST | `/chat/sessions` | Upload 1–10 PDFs → index → `{session_id}` (indexing is a job, with SSE progress) |
| POST | `/chat/sessions/{id}/messages` | `{question}` → streamed answer (SSE: `token`, `citation`, `done`, `refusal`) |
| DELETE | `/chat/sessions/{id}` | Drops the chunks and embeddings immediately |
| POST | `/pii/scan` | PDF → `{findings: [{page, bbox, type, score}]}` for the redaction UI |

## Scan relay

| Method | Path | Description |
|--------|------|-------------|
| POST | `/scan/sessions` | → `{token, qr_url, expires_in: 600}` |
| WS | `/scan/sessions/{token}` | Phone sends `page` frames (JPEG bytes); desktop receives them. Memory only. |

## Auth

`POST /auth/signup`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`. Email verification and password reset only work if the operator configures SMTP. Otherwise accounts are created active.

## Ops

`GET /healthz` (liveness), `GET /readyz` (Valkey, Postgres and the engines are reachable), `GET /metrics` (Prometheus, internal network only).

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
| `ENGINE_UNAVAILABLE` | 500 | The tool's engine isn't installed on this server |
| `NO_IMAGES` | 500 | PDF to JPG (extract mode) found no embedded images |
