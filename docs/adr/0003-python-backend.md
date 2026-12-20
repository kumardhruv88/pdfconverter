# ADR-0003 — Python (FastAPI + Celery) for backend and engines

- **Status:** accepted · **Date:** 2026-12-20

## Context
The engines we need have their best bindings in Python: pikepdf, PyMuPDF, OCRmyPDF, Docling, pdf2docx, pyHanko, Presidio, the MCP SDK and the AI tooling. Stirling-PDF uses Java and shells out to the same binaries.

## Decision
One Python codebase (`apps/backend`) provides the API (FastAPI) and the workers (Celery on Valkey). Both use the same image, with different commands. Separate queues per engine family.

## Consequences
+ Direct library access, one language for engines and AI, OpenAPI generated for free.
− Python CPU-bound work needs process-based workers (Celery prefork), which we use anyway for isolation.
