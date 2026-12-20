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
- [ ] Desk (home), Library, tool workspace layout, result page with "Continue with…"
- [ ] Job API + SSE + janitor + sandboxed workers (security gate §9 of doc 08), with `QUIRE_INLINE_JOBS` for Render free
- [ ] Static-only deploy of the client tools (public demo)

## Phase 2 — Optimize & security basics
**repair, ocr, protect, unlock, pdf-to-word**
- [ ] Password prompt flow (`PDF_ENCRYPTED` → retry)
- [ ] Batch mode + ZIP output
- [ ] Corpus + fidelity dashboard (engine benchmark report in CI artifacts)

## Phase 3 — Convert & edit
**crop, edit, sign (visual + pyHanko), redact, html-to-pdf, pdf-to-ppt, pdf-to-excel, pdf-to-pdfa, pdf-to-markdown**
- [ ] SSRF test suite green (gate)
- [ ] Redaction leakage test green (gate)

## Phase 4 — Agentic layer & workflows (the differentiator)
- [ ] Ollama service + `llm` client
- [ ] Smart Inbox (`/inspect` + rules)
- [ ] Workflows: builder UI, save/run, `$prompt` secrets
- [ ] Quire Agent: rules planner → LLM planner → plan guards → plan cards UI
- [ ] RAG: Docling ingestion → pgvector → hybrid retrieval → cited answers → Chat UI
- [ ] Guardrails wired into every AI path + metrics
- [ ] MCP server (stdio + streamable HTTP) with docs for Claude Desktop / VS Code
- [ ] **compare, scan-to-pdf, forms (fill + create + auto-detect), summarize, translate**
- [ ] Accounts (signup/login) for saved workflows and history
- [ ] Red-team + RAG eval gates green

## Phase 5 — Polish & extend
- [ ] Request signatures from others (links, audit trail, optional SMTP)
- [ ] Auto-redact suggestions (PII scan → proposed boxes)
- [ ] i18n: Hindi, Spanish, French, German, Portuguese
- [ ] PWA install + offline client tools
- [ ] Optional Tauri desktop app

## Tracking
Each checkbox becomes a GitHub issue with the label `phase-N`. The milestone view is the source of truth for status.
