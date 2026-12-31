# Quire — every PDF tool, one quiet workspace

> **Quire** is the working name. A *quire* is a set of folded sheets bound together, which is what this app does to PDFs. Rename freely: the name only appears in `README.md`, `packages/tool-registry/tools.json` (`product`) and the web app's `site.config.ts`.

Quire is a free, open-source web app with the same **31 PDF services** as the big online PDF suites (merge, split, compress, convert to/from Office, OCR, sign, redact, translate, summarize…), **13 image tools** (compress, resize, crop, convert, retouch, upscale, cut out, watermark, meme, rotate, blur faces…) plus **Workflows** that chain them. Its UI and system design are its own.

The rules we build by:

1. **100% free stack.** No paid APIs, no paid SaaS, no "free trial" services. Every dependency is open source and self-hostable. AI features run on local open-weight models.
2. **Client-first.** If a tool can run in the browser, it does, so the file never leaves the user's device. Only the heavy tools (Office conversion, OCR, compression, AI) go to our server, and those files are deleted within 1 hour.
3. **One tool registry.** Every tool is declared once in [`packages/tool-registry/tools.json`](packages/tool-registry/tools.json). The UI, API validation, docs and workflow builder all read from it.

## Documentation

Start with [docs/README.md](docs/README.md). Read it in this order:

| # | Doc | What it answers |
|---|-----|-----------------|
| 01 | [Product requirements](docs/01-product-requirements.md) | What we build, for whom, and what "done" means |
| 02 | [Research notes](docs/02-research.md) | How existing open-source PDF suites are built, with sources |
| 03 | [Architecture](docs/03-architecture.md) | System design, data flow, job lifecycle |
| 04 | [Tech stack & licenses](docs/04-tech-stack.md) | Every library, why, and its license |
| 05 | [Tool specifications](docs/05-tool-specs.md) | All 31 tools: engine, options, edge cases |
| 06 | [API specification](docs/06-api-spec.md) | REST contract between web and backend |
| 07 | [UI/UX design](docs/07-ui-ux.md) | Our own design system and flows |
| 08 | [Security & privacy](docs/08-security-privacy.md) | Threat model for a service that eats untrusted files |
| 09 | [Dev setup & conventions](docs/09-dev-guide.md) | How to run, code, test and commit |
| 10 | [Deployment](docs/10-deployment.md) | Docker Compose and free hosting options |
| 11 | [Roadmap](docs/11-roadmap.md) | Phased build plan with checklists |
| 12 | [Agentic AI layer](docs/12-agentic-ai.md) | RAG chat-with-PDF, MCP server, guardrails, workflow agent |
| — | [Decision records](docs/adr/) | Why we chose what we chose |

## Repository layout

```
quire/
├── apps/
│   ├── web/                  Next.js front end (static export): pages, tool UIs, client-side PDF engine
│   └── backend/              Python: FastAPI API + Celery workers + PDF engines (one image, two roles)
├── packages/
│   ├── tool-registry/        tools.json — the single source of truth for all tools
│   ├── pdf-client/           Browser PDF operations (pdf-lib / pdf.js) running in Web Workers
│   └── ui/                   Design-system components (tokens, buttons, drop zone, tool card…)
├── infra/
│   ├── docker/               Dockerfiles (web, backend, renderer)
│   └── caddy/                Reverse proxy config (auto-HTTPS)
├── docs/                     Everything above
├── docker-compose.yml        Full local stack
└── turbo.json, pnpm-workspace.yaml, package.json
```

## Quick start

```bash
pnpm install
pnpm --filter @quire/web dev                                   # web on :3000
cd apps/backend && pip install -e ".[dev]" && uvicorn app.main:app --reload   # api on :8000
```

**Deploy:** web → Vercel (root `apps/web`), API → Render (`render.yaml`). No Docker on your machine. See [docs/10-deployment.md](docs/10-deployment.md).

See [docs/09-dev-guide.md](docs/09-dev-guide.md) for the details.

## License

Our code is **MIT** (see [LICENSE](LICENSE)). Some optional engines (PyMuPDF, Ghostscript, pdf2docx) are AGPL/GPL. They sit behind engine adapters, and a deployment that turns them on must offer its source, which a public fork does automatically. A permissive-only build is possible. See [ADR-0002](docs/adr/0002-license-strategy.md).
