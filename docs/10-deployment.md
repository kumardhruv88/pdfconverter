# 10 — Deployment

## 0. Primary target: Vercel (web) + Render (API)

No Docker or other heavy software is needed on a developer machine. Vercel builds the web app and Render builds the API's Docker image on their own servers ([ADR-0008](adr/0008-vercel-render.md)).

### Web → Vercel
1. Import `kumardhruv88/pdfconverter` in Vercel and set **Root Directory = `apps/web`**. Vercel detects Next.js and the pnpm workspace. `apps/web/vercel.json` sets the install and build commands and the security headers.
2. Environment variable: `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com/api/v1`. Leave it empty for **static-only mode**, where only browser-side tools are shown and nothing is uploaded anywhere.
3. Every push to `main` deploys, and every PR gets a preview URL.

> Vercel's free **Hobby** plan is for non-commercial use. A commercial launch needs Pro, or another static host (Cloudflare Pages, GitHub Pages), because the export is plain static files.

### API → Render
1. In Render: **New → Blueprint**, pick this repo, and it reads [`render.yaml`](../render.yaml).
2. Set `QUIRE_CORS_ORIGINS` to your Vercel URL, e.g. `https://quire.vercel.app`. Separate several with commas.
3. Render builds `infra/docker/backend.Dockerfile` and runs it with `$PORT`. The health check is `/healthz`.
4. **Check the rate limit once.** `render.yaml` counts visitors by `CF-Connecting-IP`, because Render's edge is believed to run on Cloudflare, which overwrites that header. Render doesn't document it, so test it: send 35 quick `POST /api/v1/jobs` requests, each with a different made-up `CF-Connecting-IP` and `X-Forwarded-For`. The last ones must answer 429. If they don't, empty `QUIRE_CLIENT_IP_HEADER` and test again.

**Free-plan realities (check Render's current limits before relying on them):** the service sleeps after ~15 min idle (the first request after that takes ~1 min), RAM is small (~512 MB), background workers aren't free, and free Postgres databases expire after a set period. So, on the free plan:
- the API runs the agent planner, registry and validation (rules planner, no LLM);
- heavy server tools (LibreOffice, OCR) will run **in-process** with one job at a time (`QUIRE_INLINE_JOBS=true`, Phase 1) instead of separate Celery workers;
- local AI (Ollama) does not fit. AI features need a bigger box (see §3) or stay off.


## 1. Topology (single node)

```
Internet ─► Caddy :443 (auto-HTTPS via Let's Encrypt, free)
              ├─ /            → static web export (served by Caddy)
              ├─ /api/*       → api:8000
              └─ /mcp         → api:8000 (only if MCP HTTP is enabled)
Internal net: api, worker-pdf, worker-office, worker-ocr, worker-ai, valkey, postgres, ollama, janitor
Egress-only net: renderer (Playwright)
```

`docker-compose.yml` at the repo root defines all of it. Profiles:
- default: `caddy web api worker-pdf worker-office worker-ocr valkey postgres janitor`
- `--profile ai`: adds `ollama worker-ai`
- `--profile render`: adds `renderer`

## 2. Sizing

| Profile | vCPU | RAM | Disk |
|---------|------|-----|------|
| Core tools | 2 | 4 GB | 20 GB |
| + OCR at volume | 4 | 8 GB | 40 GB |
| + AI (CPU, 3–4B model) | 4 | 12 GB | 60 GB |
| + AI (7–8B model) | 8 | 24 GB | 80 GB |

## 3. Free hosting options

| Option | Fits | Caveats |
|--------|------|---------|
| **Own machine / office server** | Everything | Needs a public IP or a tunnel |
| **Oracle Cloud Always Free** (Ampere A1 ARM) | Everything incl. small AI models, within its free allowance | Sign-up asks for a card for verification. Free-tier capacity and terms change, so check the current limits. ARM images needed: every image we use is multi-arch. |
| **Static front end only:** Cloudflare Pages / GitHub Pages | The web app plus all **client-side tools** with no backend at all | Server tools are disabled through `NEXT_PUBLIC_API_URL=""` and the UI hides them |
| **Hugging Face Spaces (free CPU)** | Demo of the backend | Sleeps when idle; public by default; not for real user data |
| **Cloudflare Tunnel** (free) | Exposing a home server without opening ports | Cloudflare sees TLS-terminated traffic |

> The **static-only mode** is a first-class target. About half the tools work with zero servers, which is a good free public demo.

## 4. Operations
- **Backups:** only Postgres (users and workflows) needs backups: nightly `pg_dump` to another disk. Job files are ephemeral by design.
- **Janitor:** a cron container runs every 5 min, deletes `/data/jobs/*` older than their `expires_at` and expired `rag_chunk` rows, and alerts if disk use is over 80%.
- **Updates:** `docker compose pull && docker compose up -d`. Migrations run in the API entrypoint (`alembic upgrade head`).
- **Monitoring (optional):** Prometheus + Grafana (both free) scrape `/metrics`. Key alerts: queue depth > 50 for 5 min, failure rate > 5% per tool, disk > 80%.

## 5. CI/CD (GitHub Actions, free for public repos)
- `ci.yml`: lint, typecheck, unit tests (TS + Py), license check, gitleaks.
- `engines.yml`: build the backend image and run engine and corpus tests inside it.
- `release.yml`: on tag `v*`, build multi-arch images and push them to **GitHub Container Registry** (free for public packages), then create a GitHub Release.
