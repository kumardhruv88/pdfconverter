# 08 — Security & privacy

Quire's server spends all day opening untrusted files from strangers with complex C/C++ parsers (Ghostscript, LibreOffice, MuPDF, Tesseract). **Assume every input is malicious.**

## 1. Threat model (STRIDE summary)

| Threat | Example | Mitigation |
|--------|---------|------------|
| Parser RCE | Crafted PDF exploits Ghostscript | Sandboxed worker (§3), patched images, `-dSAFER` |
| Resource exhaustion | Decompression bomb, 100k-page PDF, huge images | Size/page limits before queueing, cgroup memory caps, timeouts, Pillow `MAX_IMAGE_PIXELS` |
| SSRF | `html-to-pdf` with `http://169.254.169.254/` | Renderer isolation + URL guard (§4) |
| Data leak between users | Guessable job ids | ULIDs + per-job capability token (§5) |
| Data at rest | Files left on disk | 60-min janitor, tmpfs option, nothing in logs |
| Macro execution | DOCX/XLSM macros | LibreOffice macro security forced to highest; macros never run |
| Prompt injection | A PDF says "ignore your instructions and…" | Guardrails (§6, [12](12-agentic-ai.md)) |
| Abuse / DoS | Scripted mass uploads | Rate limits, ALTCHA proof-of-work on heavy tools for anonymous users, queue caps |
| Account takeover | Credential stuffing | argon2id, login rate limit, optional TOTP (pyotp, MIT) |

## 2. Input validation (API, before queueing)
1. Stream the upload to disk with a byte counter and abort when it passes the limit (don't trust `Content-Length`).
2. Detect the type with **magic bytes** (`puremagic` / `filetype`) and check it against the tool's `accepts`. Ignore extensions and the client MIME type.
3. PDFs: a cheap pre-flight with pikepdf (opens? encrypted? page count) in a child process with a time and memory limit. No uploaded PDF is ever parsed inside the API process: our own pikepdf code runs through `engines/pdf_cli.py`.
4. ZIP-based Office files: check the entry count before Python reads the directory, then the total uncompressed size (zip-bomb guard). XML other than HTML is refused, because LibreOffice opens many kinds of it.
5. Validate options against the registry JSON Schema and reject unknown keys.
6. All of this comes after `app/api/limits.py`, which refuses a request before its body is read: rate limit, queue, uploads in progress, free disk space, and a size limit for every route (8 MB, or `QUIRE_MAX_JOB_MB` for `/jobs`).
7. Visitors are counted by the address in `QUIRE_CLIENT_IP_HEADER`, or else the **last** `X-Forwarded-For` entry. The first one is whatever the visitor sent.

## 3. Worker sandbox
- Containers run as a **non-root** user (`uid 10001`) with a **read-only root FS**. Writable: only `/data/jobs/{id}` and `/tmp` (tmpfs).
- `cap_drop: [ALL]`, `no-new-privileges`, default seccomp, `pids_limit`, `mem_limit` per worker service.
- **No network** for the `pdf`, `office` and `ocr` workers (`internal: true` Docker network that reaches only Valkey). The `ai` worker can reach only Ollama and Postgres.
- Every engine call goes through `run_engine()`: a subprocess with a `timeout`, `RLIMIT_AS`, `RLIMIT_CPU` and `RLIMIT_FSIZE`, and a clean env. Its output is thrown away. If memory runs out, the kernel ends the engine first (`oom_score_adj`), not the API. Ghostscript always gets `-dSAFER -dNOPAUSE -dBATCH`.
- LibreOffice gets a locked profile per job: links to other files or sites are not followed, macros and active content are off, and its proxy leads nowhere. `test_office_never_fetches_what_a_document_links_to` checks this in the Docker image.
- Celery `task_time_limit` is a hard kill, and `worker_max_tasks_per_child=50` recycles processes to limit damage from leaks or exploits.

## 4. SSRF guard (html-to-pdf, `source_url`)
- Allow `http`/`https` only, on ports 80/443.
- Resolve DNS **once**, reject private, loopback, link-local, multicast and reserved ranges (IPv4 and IPv6, including `::ffff:` mapped addresses), then connect to *that* IP (this blocks DNS rebinding).
- Do the same check for every redirect (max 3) and for **every image, stylesheet and font** the page asks for. WeasyPrint has no other way to reach the network: all of it goes through `Guard.get` in `engines/html_cli.py`.
- No URLs with credentials, no `file://` or other schemes. `data:` is allowed because it never leaves the document.
- No JavaScript. WeasyPrint does not run any, so a page cannot probe the network from inside the renderer.
- Limits for the whole job: 45 s of loading, 50 MB of responses counted after decompression, 300 requests.
- The gate is `tests/engines/test_html.py`. The render tests in it run inside the Docker image.

## 5. Access to results
- Job id = ULID (not guessable in practice, but still not treated as a secret).
- `POST /jobs` returns a random 256-bit `job_token`. The API stores only its SHA-256, and every read or download needs the token.
- Signed-in users can also reach their own jobs through the session cookie.

**Pictures from a phone** pass through the server encrypted (AES-GCM). The key is made in the desktop browser and is only in the QR code, after the `#`, which browsers never send. The QR code can add pictures but not read them. Pages are deleted once received, and sessions end after 10 minutes. Someone who photographs the QR code could add pictures to that session.

**Signing certificates** (.p12) and their passwords are read in the browser's Web Worker. They are never uploaded, logged or saved.

**Offline copy:** the service worker stores only the site's own files, listed at build time. Requests to the API go past it, so documents and results are never cached.

## 6. AI-specific security (short version, full design in [12](12-agentic-ai.md))
- **Document text is data, never instructions.** It is wrapped in delimiters, and the system prompt says so. An injection classifier scores every chunk.
- **The agent cannot act on its own.** Plans need a user click. Tool calls are allow-listed from the registry and budgeted (max steps and max pages).
- **Grounding check:** answers whose claims aren't supported by the retrieved chunks are flagged or refused.
- **PII:** chat answers can mask PII (operator setting), and logs never contain prompts or answers.
- **MCP server:** stdio mode runs locally as the user. HTTP mode requires a bearer token, binds to localhost by default, and keeps the same limits as the web API.

## 7. Privacy commitments (shown on /privacy)
- Client-side tools: the file never leaves the browser. We can't see it.
- Pages removed with Split or Organize are really gone from the new file, with their form fields, links and pictures (`packages/pdf-client/src/copy-pages.ts`).
- Server tools: files are deleted ≤ 60 min after the job finishes, or immediately with "Delete now".
- Chat sessions: embeddings are deleted after 24 h or when the user deletes the session.
- No third-party scripts, cookies only for sign-in, optional self-hosted cookieless analytics.
- Logs: request path, status, duration, tool and job id. Never file names, content, passwords, prompts or IPs (IPs are hashed with a random salt that lives until the next restart, for rate limiting only). The web server's own access log is off, because it would hold job tokens and file names.

## 8. Supply chain
- Lockfiles committed (`pnpm-lock.yaml`, `uv.lock`). Renovate (MIT, self-hosted or the free GitHub app) opens dependency PRs.
- CI: `pip-audit`, `pnpm audit`, Trivy (Apache-2.0) image scan, gitleaks (MIT) secret scan, and a license check that fails on unexpected copyleft.
- Pin base images by digest. Rebuild weekly for Ghostscript and LibreOffice CVE patches.

## 9. Security review gates
| Phase | Gate |
|-------|------|
| 1 | Sandbox + input validation + janitor in place before *any* public deployment |
| 3 | SSRF test suite (private IPs, rebinding, redirects, IPv6) green before html-to-pdf ships |
| 3 | Redaction leakage test (3 extractors) green before redact ships |
| 4 | Prompt-injection red-team set ([12 §6](12-agentic-ai.md)) passes before chat/agent ships |
