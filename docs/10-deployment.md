# 10 — Deployment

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
