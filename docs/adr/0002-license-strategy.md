# ADR-0002 — License: our code MIT, copyleft engines isolated

- **Status:** accepted · **Date:** 2026-12-20

## Context
The repository is MIT. The best free engines for some tools are copyleft: PyMuPDF (AGPL-3.0), Ghostscript (AGPL-3.0), pdf2docx (GPL-3.0), Ultralytics YOLO used by form detection (AGPL-3.0). Paid commercial licenses are ruled out by the "free only" rule.

## Decision
1. All code in this repo stays **MIT**.
2. Copyleft engines are used only through **engine adapters** (`app/engines/`). Ghostscript runs as a separate process (CLI). Python copyleft libs are imported only inside their adapter modules.
3. `QUIRE_ALLOW_COPYLEFT` (default `true`) controls whether those adapters load. With `false`, the permissive fallbacks are used (pikepdf, pypdfium2, LibreOffice import, rasterized redaction).
4. A deployment that enables copyleft engines must offer users the corresponding source (AGPL §13). The footer's **Source** link to the public repository satisfies this for unmodified or published forks.
5. `/licenses` lists every engine and its license at runtime.

## Consequences
+ Best quality by default while keeping the codebase permissive.
+ Companies that can't accept AGPL get a working build with one flag.
− Some features degrade in permissive mode (redaction rasterizes, PDF→Word is basic). This is documented per tool.
− **Not legal advice.** Have counsel review before any commercial distribution.
