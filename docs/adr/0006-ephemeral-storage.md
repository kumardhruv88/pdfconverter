# ADR-0006 — Ephemeral files on a local volume with a 1-hour TTL

- **Status:** accepted · **Date:** 2026-12-20

## Context
Server jobs need somewhere to put inputs and outputs. Object storage (S3/MinIO) adds a service, cost or licensing churn for files that live under an hour.

## Decision
Jobs write to `/data/jobs/{job_id}/{in,out}` on a local volume (optionally tmpfs). A janitor deletes them at `expires_at` (completion + 60 min). For multi-node setups later, an S3-compatible backend (e.g. Garage or SeaweedFS, both free) can sit behind the same `Storage` interface.

## Consequences
+ Simple, fast, nothing to configure.
− Single node only until the `Storage` interface gets a second implementation.
