# 11 — Roadmap

Each phase ends with something usable. Ship to `main` continuously, one tool or feature per PR.

## Phase 0 — Foundation
- [x] Product, architecture, security, UX and agentic docs
- [x] Monorepo layout, tool registry (`tools.json`) with all tools
- [x] Backend package skeleton: config, registry loader, guardrails core, rule-based agent planner, workflow validator, RAG fusion/chunking, MCP server skeleton, tests
- [x] Scaffold Next.js app (`apps/web`): Desk, library, 33 static tool pages, schema-driven options, agent bar, worker-run client tools
- [x] Deploy configs: Vercel (`apps/web/vercel.json`) + Render (`render.yaml`)
- [x] `packages/pdf-client` Web Worker + Comlink bridge (merge, rotate, page numbers, watermark implemented)
- [x] CI: lint + test + gitleaks (license check still to add)
- [x] docker-compose: caddy, valkey, postgres(pgvector), api, workers, ollama profile

## Phase 1 — Client-side core + first server tools
Client: **merge, split, organize, rotate, jpg-to-pdf, page-numbers, watermark, pdf-to-jpg (pages)**
Server: **compress, word/ppt/excel-to-pdf**
- [x] Client tools: merge, split, organize (page grid), rotate, jpg-to-pdf (EXIF-aware), page-numbers, watermark, pdf-to-jpg (pdf.js)
- [x] Server tools: compress (Ghostscript → pikepdf fallback), word/ppt/excel-to-pdf (LibreOffice). Office conversion is untested until the Render image runs.
- [x] Desk (home), Library, tool workspace layout, result page with "Continue with…" and download-all ZIP
- [x] Job API: streamed uploads, magic-byte sniffing, PDF preflight, capability tokens, SSE, janitor, rate limit, queue cap, inline runner (`QUIRE_INLINE_JOBS`)
- [ ] Separate sandboxed Celery workers + Valkey job store (needs a host with background workers)
- [ ] Static-only deploy of the client tools (public demo)

## Phase 2 — Optimize & security basics
**repair, ocr, protect, unlock, pdf-to-word**
- [x] repair, protect (AES-256), unlock (pikepdf), plus PDF to JPG "extract images" mode
- [x] ocr (OCRmyPDF, 11 languages), pdf-to-word (pdf2docx, LibreOffice fallback, OCR first for scans)
- [x] Password prompt flow (`PDF_ENCRYPTED` → unlock in the browser → retry)
- [x] CI builds the server image and runs the real engines in it with 512 MB
- [x] Merge, split and organize keep links, form fields and bookmarks
- [x] Batch mode + ZIP output (download-all in the browser)
- [ ] Corpus + fidelity dashboard (engine benchmark report in CI artifacts)

## Phase 3 — Convert & edit
**crop, edit, sign (visual + pyHanko), redact, html-to-pdf, pdf-to-ppt, pdf-to-excel, pdf-to-pdfa, pdf-to-markdown**
- [x] SSRF test suite green (gate)
- [x] Redaction leakage test green (gate): pdfminer, MuPDF and PDFium find nothing
- [x] crop, edit, sign (visual), redact, pdf-to-powerpoint, pdf-to-excel, pdf-to-pdfa, pdf-to-markdown
- [x] html-to-pdf (WeasyPrint: pages that need JavaScript do not render fully)
- [x] sign: certificate-based signatures, in the browser (RSA, one signature per file)

## Phase 4 — Agentic layer & workflows (the differentiator)
- [x] `llm` client (tested with a fake model; **not yet run against a real Ollama**)
- [x] Smart Inbox: the desk looks inside a dropped PDF, on the device
- [x] Workflows: builder, save in the browser, run step by step, passwords asked on every run and never saved
- [x] Quire Agent: rules planner → LLM planner → plan guards → plan that runs after a click
- [x] Chat: passages with page numbers on the device; opt-in cited answers from a server model, sessions in memory
- [x] Guardrails on every AI path
- [x] Guard metrics
- [ ] pgvector store and Docling parsing (only needed for large or long-lived collections)
- [x] MCP server, stdio and streamable HTTP, tested with a real MCP client
- [x] compare, forms (fill), summarize, scan-to-pdf (camera and clean-up), find personal data
- [x] forms: create and auto-detect fields
- [x] scan-to-pdf: page edges, perspective, phone to desktop by QR code
- [x] translate (needs a local model on the server; **not yet run against a real one**)
- [x] Workflows can be exported and imported as a file
- [ ] Accounts for saved workflows and history. Deferred: Render's free Postgres expires, so a free deployment would lose them
- [x] RAG golden set, search scored in CI
- [ ] Run the golden set with a real model

## Phase 5 — Polish & extend
- [x] Request signatures from others: the request travels in the PDF, no account needed (**not yet tried in a real browser**)
- [ ] Signature requests by link, with an audit trail. Needs accounts and lasting storage
- [x] Redact suggestions (find personal data → words to remove)
- [x] i18n of the main screens: Hindi, Spanish, French, German, Portuguese (**machine-written, needs a check by native speakers**)
- [x] i18n of every other screen. A test finds text that was not translated. The licenses page stays English
- [x] PWA install + offline client tools (offline use not yet tried in a real browser)
- [x] Full review before deployment: bugs, security, accessibility, page weight (**screens not yet tried in a real browser or with a screen reader**)
- [x] Light redesign with coloured paper, live demos on the home, chat and workflow pages
- [x] 13 image tools on their own page (**not yet tried in a real browser**)
- [x] Image page led by scrolling: landscape with depth, one picture through five tools, compare slider
- [x] HEIC, TIFF and Photoshop files; GIFs in every browser
- [x] Watermark with a logo, split by file size, pages from several PDFs in one grid, allow editing in Protect, larger page numbers
- [x] Chat over several PDFs, quick search (Ctrl+K)
- [ ] Optional Tauri desktop app

## Tracking
Each checkbox becomes a GitHub issue with the label `phase-N`. The milestone view is the source of truth for status.
