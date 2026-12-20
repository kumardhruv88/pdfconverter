# Quire documentation

These docs are the foundation for the build. When code and docs disagree, fix whichever is wrong in the same PR. The docs are not allowed to go stale.

## Reading order

1. **[01 — Product requirements](01-product-requirements.md):** scope, personas, the 31 tools, non-goals, success metrics.
2. **[02 — Research notes](02-research.md):** what we learned from Stirling-PDF, BentoPDF and others; engine trade-offs.
3. **[03 — Architecture](03-architecture.md):** the hybrid client/server design, job lifecycle, storage, workflows.
4. **[04 — Tech stack & licenses](04-tech-stack.md):** every dependency with its license and the reason for it.
5. **[05 — Tool specifications](05-tool-specs.md):** a build card for each tool.
6. **[06 — API specification](06-api-spec.md):** endpoints, payloads, errors.
7. **[07 — UI/UX design](07-ui-ux.md):** our design language, which is deliberately not a copy of any existing site.
8. **[08 — Security & privacy](08-security-privacy.md):** untrusted-file handling, SSRF, sandboxing, retention.
9. **[09 — Dev guide](09-dev-guide.md):** setup, conventions, testing, git.
10. **[10 — Deployment](10-deployment.md):** compose stack, free hosting, operations.
11. **[11 — Roadmap](11-roadmap.md):** phases and checklists. **This is the plan we follow.**
12. **[12 — Agentic AI layer](12-agentic-ai.md):** RAG, the MCP server, guardrails, the workflow agent. This is what makes Quire different.

## Decision records (ADRs)

| ADR | Decision |
|-----|----------|
| [0001](adr/0001-hybrid-client-server.md) | Run tools in the browser when possible, on the server when necessary |
| [0002](adr/0002-license-strategy.md) | Keep our code MIT; isolate copyleft engines behind adapters |
| [0003](adr/0003-python-backend.md) | Python (FastAPI + Celery) for the backend and engines |
| [0004](adr/0004-nextjs-static-export.md) | Next.js with static export for the front end |
| [0005](adr/0005-local-ai-only.md) | AI features use local open-weight models only |
| [0006](adr/0006-ephemeral-storage.md) | Files are ephemeral: local volume, 1-hour TTL |
| [0007](adr/0007-agentic-layer.md) | Agentic layer: local LLM, pgvector RAG, MCP server, guardrails on every AI path |
| [0008](adr/0008-vercel-render.md) | Deploy web on Vercel and API on Render; no local Docker |

To add an ADR, copy [adr/template.md](adr/template.md), take the next number, and link it here.

## Glossary

| Term | Meaning |
|------|---------|
| **Tool** | One user-facing service, e.g. `compress`. Declared in `tools.json`. |
| **Runtime** | Where a tool executes: `client` (browser), `server` (worker) or `hybrid` (client preferred, server fallback). |
| **Engine** | The library or binary that does the work (qpdf, Ghostscript, LibreOffice…). |
| **Job** | One server-side execution of a tool on one set of input files. |
| **Workflow** | An ordered chain of tools whose output feeds the next step. |
| **Artifact** | A file a job produces. Stored for at most 1 hour. |
