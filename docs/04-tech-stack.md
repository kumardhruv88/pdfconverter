# 04 — Tech stack & licenses

**Hard rule:** every entry is free and open source and runs on our own hardware. No paid APIs, no "free tier" SaaS that the product depends on. Licenses were last checked on 2026-12-20. Run `scripts/check-licenses` (Phase 0) in CI.

Legend: ✅ permissive · ⚠️ copyleft (isolated per [ADR-0002](adr/0002-license-strategy.md)) · 🔍 verify before shipping

## Front end (`apps/web`)

| Concern | Choice | License | Why |
|---------|--------|---------|-----|
| Framework | Next.js (App Router, `output: 'export'`) | MIT ✅ | SEO pages per tool, static hosting, React ecosystem |
| Language | TypeScript (strict) | Apache-2.0 ✅ | |
| Styling | Tailwind CSS | MIT ✅ | Design tokens as CSS variables |
| Primitives | Radix UI + shadcn/ui (copied in, restyled) | MIT ✅ | Accessible by default |
| State | Zustand (UI) + TanStack Query (server state) | MIT ✅ | |
| Drag & drop sort | dnd-kit | MIT ✅ | Page reorder in Merge/Organize |
| PDF render | pdf.js (`pdfjs-dist`) | Apache-2.0 ✅ | Thumbnails, preview, text extraction |
| PDF write | pdf-lib + @pdf-lib/fontkit | MIT ✅ | Client tools |
| PDF unlock | @cantoo/pdf-lib | MIT ✅ | Fork of pdf-lib that can decrypt. Used only in `unlock.ts`: its saved files keep outdated leftover objects that we have to remove |
| Worker RPC | Comlink | Apache-2.0 ✅ | Clean Web Worker API |
| Page editors | Our own (SVG + pointer events) | MIT ✅ | Crop, Edit, Sign, Redact. Small enough not to need Konva or signature_pad, and every object works from the keyboard |
| Diff | jsdiff + pixelmatch | BSD-3 / ISC ✅ | Compare PDF |
| Doc scanning | Our own code (`page-quad.ts`) | — | Edge detection without the 8 MB OpenCV download |
| QR code | qrcode-generator | MIT ✅ | Scan with a phone |
| HEIC | libheif-js | LGPL-3.0 ⚠️ (dynamic WASM, allowed) 🔍 | iPhone photos |
| ZIP | fflate | MIT ✅ | Batch downloads |
| i18n | next-intl | MIT ✅ | |
| Icons | Lucide | ISC ✅ | |
| Fonts | Instrument Sans, Instrument Serif, JetBrains Mono | OFL ✅ | Self-hosted, no Google Fonts CDN call |
| Captcha (abuse) | ALTCHA (proof-of-work, self-hosted) | MIT ✅ | No third-party captcha |

## Backend (`apps/backend`)

| Concern | Choice | License | Why |
|---------|--------|---------|-----|
| Language | Python 3.12 | PSF ✅ | Best PDF/AI library ecosystem |
| Packaging | uv | MIT/Apache ✅ | Fast, lockfile |
| API | FastAPI + Uvicorn | MIT/BSD ✅ | Async, OpenAPI for free, Pydantic |
| Validation & settings | Pydantic v2, pydantic-settings | MIT ✅ | |
| Task queue | Celery | BSD-3 ✅ | Mature: routing per queue, time limits, retries |
| Broker / cache | **Valkey** (not Redis 7.4+) | BSD-3 ✅ | Redis changed its license; Valkey is the BSD fork |
| Database | PostgreSQL 16 + **pgvector** | PostgreSQL ✅ | Users, workflows, RAG vectors in one DB |
| ORM / migrations | SQLAlchemy 2 + Alembic | MIT ✅ | |
| Auth | Our own: argon2-cffi + PyJWT, httpOnly cookies | MIT ✅ | No hosted auth service |
| Rate limiting | slowapi (Valkey backend) | MIT ✅ | |
| Logging | structlog | MIT/Apache ✅ | |
| Metrics | prometheus-client | Apache-2.0 ✅ | |

## PDF & conversion engines

| Tool area | Engine | License | Notes |
|-----------|--------|---------|-------|
| Structure, repair, encrypt, linearize | **pikepdf / qpdf** | MPL-2.0 / Apache-2.0 ✅ | Default for most server ops |
| Compress, PDF/A, repair fallback | **Ghostscript** (CLI, subprocess) | AGPL-3.0 ⚠️ | Best compression; separate process |
| Render, text with positions, true redaction | **PyMuPDF** | AGPL-3.0 ⚠️ | Fallback: pypdfium2 ✅ (rendering/text). Redaction without PyMuPDF = rasterize the page. |
| Render / text (permissive path) | pypdfium2 | Apache-2.0/BSD-3 ✅ | |
| Office → PDF | **LibreOffice** via **unoserver** | MPL-2.0 / MIT ✅ | Warm process pool |
| PDF → Word | pdf2docx (pinned) | GPL-3.0 ⚠️ | Unmaintained upstream; watch pdf2docx-plus |
| PDF → PPT | python-pptx, pdfplumber, pypdfium2 | MIT / BSD ✅ | Page image without text + editable text boxes |
| PDF → Excel / Markdown | **pdfplumber** | MIT ✅ | Fits a 512 MB server. Docling needs PyTorch, so it stays an option for bigger hosts |
| Excel write | openpyxl | MIT ✅ | |
| OCR | **OCRmyPDF** + **Tesseract** | MPL-2.0 / Apache-2.0 ✅ | OCRmyPDF calls Ghostscript for PDF/A |
| PDF/A validation | veraPDF (CLI) | GPL-3.0 / MPL-2.0 dual ✅ | Use under MPL |
| HTML → PDF | WeasyPrint 68+ | BSD-3 ✅ | No JavaScript. Chosen over Chromium, which needs more memory than the free 512 MB server has and can be used to attack the internal network |
| Digital signatures | pyHanko | MIT 🔍 | PAdES, self-signed or user-provided certificate |
| Form detection | Our own rules (`detect-fields.ts`) | — | In the browser, no model |
| Image handling | Pillow | MIT-CMU ✅ | |

## AI / agentic layer (see [12](12-agentic-ai.md))

| Concern | Choice | License |
|---------|--------|---------|
| LLM runtime | **Ollama** (OpenAI-compatible API) | MIT ✅ |
| Chat model | Open-weight 3–8B instruct, Apache-2.0/MIT licensed. **Pin the exact tag in `.env`.** | 🔍 per model |
| Embeddings | `nomic-embed-text` (Ollama) or bge-small via fastembed | Apache-2.0 / MIT 🔍 |
| Vector search | pgvector (HNSW) + Postgres full-text (BM25-like) = hybrid | PostgreSQL ✅ |
| Reranker (optional) | bge-reranker-base via fastembed | MIT 🔍 |
| Document parsing for RAG | Docling (layout-aware chunks with page numbers) | MIT ✅ |
| MCP | `mcp` Python SDK (FastMCP) | MIT ✅ |
| PII guard | Microsoft Presidio (analyzer + anonymizer) + regex fallback | MIT ✅ |
| Translation | Ollama + PyMuPDF `insert_htmlbox` | MIT / AGPL ⚠️ |
| Extractive summary fallback | sumy (TextRank) | Apache-2.0 ✅ |
| Evals | pytest + our own golden Q/A set (RAGAS-style metrics, implemented locally) | MIT ✅ |

## Tooling & infra

| Concern | Choice | License |
|---------|--------|---------|
| Monorepo | pnpm workspaces + Turborepo | MIT ✅ |
| Lint/format (TS) | ESLint + Prettier | MIT ✅ |
| Lint/format (Py) | Ruff, mypy | MIT ✅ |
| Tests | Vitest, Playwright (e2e), pytest, hypothesis | MIT/Apache ✅ |
| Containers | Docker **Engine** (Linux/WSL) or Podman | Apache-2.0 ✅ |
| Reverse proxy | Caddy (automatic HTTPS) | Apache-2.0 ✅ |
| CI | GitHub Actions (free for public repos) | ✅ |
| Error tracking (optional) | GlitchTip (self-hosted, Sentry-compatible) | MIT ✅ |
| Analytics (optional) | Umami (self-hosted, cookieless) | MIT ✅ |

> ⚠️ **Docker Desktop** is free for personal use and small businesses only. Large companies need a paid subscription. Develop on Docker Engine in WSL2, or on Podman, to stay at $0.

## Things we deliberately do NOT use

| Rejected | Reason |
|----------|--------|
| OpenAI / Anthropic / Google APIs, Adobe PDF Services, CloudConvert, ConvertAPI, Aspose | Paid or metered |
| Redis ≥ 7.4 | Source-available license. Valkey is a drop-in replacement. |
| MinIO | Community edition direction changed; a local volume is enough for 1-hour files ([ADR-0006](adr/0006-ephemeral-storage.md)) |
| Google Fonts / reCAPTCHA / Google Analytics | Third-party calls leak user data |
| Hosted vector DBs (Pinecone etc.) | Paid; pgvector is enough |
