# @quire/pdf-client

Browser-side PDF engine. Tools run inside a Web Worker (`src/worker.ts`, exposed with Comlink) so files never leave the device and the UI never freezes. Phase 1 adds split, organize, jpg-to-pdf, pdf-to-jpg (pdf.js) and crop.

| Tool | File |
|------|------|
| merge | `src/tools/merge.ts` |
| rotate | `src/tools/rotate.ts` |
| page-numbers | `src/tools/page-numbers.ts` |
| watermark | `src/tools/watermark.ts` |
