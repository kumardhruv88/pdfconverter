# 09 — Dev setup & conventions

## Prerequisites (all free)
- Node.js 22+ and pnpm 9+ (`corepack enable`)
- Python 3.12 and **uv** (`pip install uv` or the official installer)
- **No Docker needed.** Valkey/Postgres are only required from Phase 1/4; use Render's managed instances or a native install then.
- Optional local engines for running without Docker: `qpdf`, `ghostscript`, `libreoffice`, `tesseract`, `ocrmypdf`
- Optional AI: [Ollama](https://ollama.com) with the models named in `.env.example`

## First run
```bash
git clone https://github.com/kumardhruv88/pdfconverter.git quire && cd quire
cp .env.example .env
pnpm install
pnpm --filter @quire/web dev                       # web :3000 (client tools work without any backend)
cd apps/backend && pip install -e ".[dev]"          # or: uv sync --extra dev
cd apps/backend && uvicorn app.main:app --reload    # api :8000 (registry, agent planner)
```

The backend's pure modules (guardrails, agent rules, RAG fusion) need none of these services:
```bash
cd apps/backend && python -m pytest -q
```

## Repository conventions

### Branches & commits
- `main` is always deployable. Work on `feat/<tool-or-area>` and `fix/<thing>` branches. Squash-merge PRs.
- **Conventional Commits:** `feat(compress): add extreme level`, `fix(api): reject zip bombs`, `docs:`, `test:`, `chore:`.
- One logical change per commit. A commit that adds a tool includes its registry entry, handler, tests and doc card.

### Adding a tool (checklist)
1. Add the entry to `packages/tool-registry/tools.json` (with an options JSON Schema).
2. Write the handler: `packages/pdf-client/src/tools/<id>.ts` (client) or `apps/backend/app/engines/<id>.py` (server).
3. Add tests: a unit test plus at least 3 corpus files (normal, edge, hostile).
4. Add copy: `apps/web/messages/en.json → tools.<id>`.
5. Add or update the build card in [05](05-tool-specs.md).
6. If the tool is agent-callable, add 2+ planner test goals.

### Code style
- **TS:** strict mode, no `any`, ESLint + Prettier. Components in PascalCase, hooks as `useX`, and no default exports except Next pages.
- **Python:** Ruff (lint + format), mypy `--strict` on `app/`, type hints everywhere, Pydantic models at boundaries.
- **No file content in logs**, ever. Lint rule: no `print`/`logger` calls with `content`, `text` or `bytes` variables in `engines/` (custom Ruff rule list).

## Testing

| Layer | Tool | Where |
|-------|------|-------|
| Pure logic | pytest / Vitest | `apps/backend/tests`, `packages/*/src/**/*.test.ts` |
| Engines | pytest against the corpus (marked `engine`, needs binaries) | `apps/backend/tests/engines` |
| API | pytest + httpx `AsyncClient` | `apps/backend/tests/api` |
| E2E | Playwright | `apps/web/e2e` |
| AI evals | pytest (marked `eval`, needs Ollama) | `apps/backend/tests/rag_golden`, `tests/agent_goals` |

### Test corpus
`apps/backend/tests/corpus/` holds PDFs **we generate or that are clearly redistributable** (public domain or CC0). Categories: `normal/`, `scanned/`, `encrypted/`, `broken/`, `huge/` (generated on the fly, not committed), `hostile/` (zip bombs, recursive objects, JavaScript). Each file has a `.yaml` sidecar with its expected properties.

## Definition of done (per tool)
- [ ] Acceptance criteria from [05](05-tool-specs.md) pass in CI
- [ ] Works on keyboard only and at 360 px
- [ ] Error codes mapped to copy
- [ ] Privacy badge correct (client/server)
- [ ] Docs card updated

## Translating the interface
- The English text is the key: `t('Drop files')` in a client component, `<T>Drop files</T>` in a page. Values go in braces: `t('Remove {name}', { name })`.
- Add the same key to every file in `apps/web/src/i18n/`. `i18n.test.ts` fails when a language misses a text or a brace.
- New language: add its JSON file, one line in `LANGUAGES` (`translate.ts`), one in `load` (`index.tsx`) and one in the test.

## Offline copy
`pnpm build` ends with `scripts/offline.mjs`, which writes `out/sw.js`. It is only registered in production builds, so `pnpm dev` never serves old files.
