# ADR-0004 — Next.js with static export for the front end

- **Status:** accepted · **Date:** 2026-12-20

## Context
Online PDF tools get most of their traffic from search ("compress pdf"), so every tool needs its own fast, indexable page. We don't want a Node server in production.

## Decision
Next.js App Router with `output: 'export'`. Tool pages are generated from the registry at build time. All dynamic behavior is client-side and talks to the FastAPI backend.

## Consequences
+ Any static host works (Caddy, GitHub Pages, Cloudflare Pages). SEO is good.
− No Next server features (route handlers, ISR, image optimization). Not needed.
