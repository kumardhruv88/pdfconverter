# ADR-0008 — Deploy on Vercel (web) and Render (API); no local Docker

- **Status:** accepted · **Date:** 2026-12-20 · Refines [ADR-0006](0006-ephemeral-storage.md) and [doc 10](../10-deployment.md)

## Context
The team doesn't want heavy local tooling (Docker Desktop and similar). We need free hosting with Git-push deploys.

## Decision
- **Web:** Vercel, root directory `apps/web`, static export.
- **API:** a Render web service built from `infra/docker/backend.Dockerfile` by Render, defined in `render.yaml`.
- **Local dev:** Node + Python only. Pure modules and client tools need no services. `docker-compose.yml` stays for anyone who wants to self-host on their own server.
- **Render free tier:** heavy jobs run in-process, one at a time (`QUIRE_INLINE_JOBS`), until a paid worker or a bigger host is available.

## Consequences
+ $0, push-to-deploy, nothing heavy to install.
− Cold starts and small RAM on Render free. LibreOffice/OCR jobs are slow, and AI models don't fit.
− Vercel Hobby is non-commercial. Moving to any static host is trivial if needed.
