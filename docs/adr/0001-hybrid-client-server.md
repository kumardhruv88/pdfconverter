# ADR-0001 — Hybrid runtime: browser first, server when necessary

- **Status:** accepted · **Date:** 2026-12-20

## Context
BentoPDF shows that most organize/edit tools run fine in the browser with pdf-lib and pdf.js. Stirling-PDF shows that Office conversion, OCR and strong compression need native engines (LibreOffice, Tesseract, Ghostscript). The WASM builds of those engines are large downloads and slow on phones.

## Decision
Each tool declares `runtime: client | server | hybrid` in the registry. Client tools run in a Web Worker and never upload. Server tools run as sandboxed jobs. Hybrid tools try the client first and fall back to the server for big inputs or missing capabilities.

## Consequences
+ Privacy and zero server cost for about half the tools. A static-only deployment is possible.
+ The same progress/result interface hides where a tool runs.
− Two implementations for hybrid tools, so keep them rare.
− Workflows must orchestrate across both runtimes (the browser orchestrator handles this).
