# 05 — Tool specifications

One build card per tool. `id` matches `packages/tool-registry/tools.json`. **AC** = acceptance criteria, which are tested against the corpus in `apps/backend/tests/corpus/` (see [09](09-dev-guide.md#test-corpus)).

Shared rules for every tool:
- Encrypted input → error `PDF_ENCRYPTED` → the web app asks for the password, **unlocks the file in the browser**, and runs again with the plain copy. The password is never sent to the server. API and MCP clients run `unlock` first.
- Output name: `<input-stem>_<tool-suffix>.<ext>` (e.g. `report_compressed.pdf`). Batch output → `quire_<tool>_<n>-files.zip`.
- Preserve metadata (title, author) unless the tool's purpose is to change it. Set `Producer` to `Quire`.

---

## Organize

### `merge` — Merge PDF · client
- **Engine:** pdf-lib `copyPages` into a new document. Keep bookmarks if possible (pdf-lib can't copy outlines natively, so rebuild a top-level outline with one entry per source file).
- **Options:** file order (drag), `addBlankForOdd` (bool, for duplex printing).
- **Edge cases:** mixed page sizes (keep them as they are); form fields with the same names in two files (rename with a `_n` suffix to avoid merged fields).
- **AC:** 2–50 files; page count = sum of inputs; text stays selectable.

### `split` — Split PDF · client
- **Modes:** `ranges` ("1-3, 5, 8-"), `every` (N pages), `extract` (selected pages → one file or one file each), `size` (≈ X MB per part, server fallback).
- **Output:** one PDF, or a ZIP if there is more than one.
- **AC:** the range parser rejects overlaps and out-of-bounds input with an inline error.

### `organize` — Organize PDF · client
- Thumbnail grid (dnd-kit): reorder, delete, rotate per page, duplicate, insert blank, insert pages from another PDF. Multi-select with Shift and Ctrl.
- **AC:** keyboard-only reordering works (Space to pick, arrows to move).

### `rotate` — Rotate PDF · client
- Per page or all; 90/180/270. Multiple files. Sets `/Rotate` (lossless, no re-render).

### `crop` — Crop PDF · client
- Draw a crop box on a preview, apply to the current page, all pages, or even/odd pages. Sets `CropBox` (and `MediaBox` if "hard crop" is chosen).
- Auto-detect margins: render with pdf.js and find the non-white bounding box.
- **Note:** a CropBox crop is reversible, and the hidden content still exists. Say so in the UI. Use **Redact** to remove content.

## Optimize

### `compress` — Compress PDF · server · queue `pdf`
- **Levels:** `extreme` (GS `/screen`, 72 dpi), `recommended` (GS `/ebook`, 150 dpi), `low` (GS `/printer`, 300 dpi + qpdf object streams).
- **Pipeline:** Ghostscript at the chosen level → pikepdf `save(compress_streams=True, object_stream_mode=generate)` → **if output ≥ input, return the input** with the note "already optimized".
- **Permissive build:** pikepdf only (recompress images with Pillow, dedupe objects).
- **AC:** never larger than the input; text stays selectable; the reported size reduction is correct.

### `repair` — Repair PDF · server · queue `pdf`
- **Engines in order:** qpdf (`pikepdf.open` + save) → Ghostscript re-write → PyMuPDF `clean`. Return the first that opens and renders all pages.
- **AC:** report "recovered N of M pages" when the repair is partial.

### `ocr` — OCR PDF · server · queue `ocr`
- **Engine:** OCRmyPDF `--skip-text` (default) or `--force-ocr`, `-l <langs>`, `--rotate-pages --deskew`, `--output-type pdf`.
- **Languages:** the image ships eng, hin, spa, fra, deu, por, ita, rus, ara, chi_sim and jpn (up to 4 per job). To add one, install its `tesseract-ocr-*` package in the Dockerfile and list it in `apps/web/src/lib/languages.ts`. A language that isn't installed returns `LANGUAGE_UNAVAILABLE`.
- **Restricted files:** OCRmyPDF refuses encrypted input. If the file opens without a password and copying is allowed, it runs on a decrypted copy. If copying is not allowed, the owner password is needed (`PDF_ENCRYPTED`).
- **AC:** output text is searchable; the visual appearance is unchanged; pages that are already text are skipped.

## Convert to PDF

### `word-to-pdf`, `powerpoint-to-pdf`, `excel-to-pdf` — server · queue `office`
- **Engine:** unoserver `convert --convert-to pdf`. Excel option: `fitToPage` (sets the page scale through a LibreOffice filter option).
- **Accepts:** doc, docx, odt, rtf, txt / ppt, pptx, odp / xls, xlsx, ods, csv.
- **Fonts:** the image bundles fonts with metrics compatible with MS core fonts (Liberation, Carlito, Caladea) plus Noto for scripts. Missing fonts are the #1 cause of fidelity bugs.
- **Macros:** disabled (`MacroSecurityLevel` high). Never execute document macros.
- **AC:** the corpus documents render with the same page count as the reference PDF ±1.

### `jpg-to-pdf` — client
- jpg, png, webp, gif (first frame), heic (libheif-js), bmp.
- **Options:** orientation (auto/portrait/landscape), page size (fit image, A4, Letter), margin (0/small/big), one PDF vs one per image.
- Honor EXIF orientation. Embed JPEGs as-is (no recompression).

### `html-to-pdf` — server · queue `render`
- **Engine:** Playwright Chromium `page.pdf()` in the isolated `renderer` container.
- **Input:** URL or pasted HTML. Options: page size, margins, landscape, "screen vs print CSS", wait-for-network-idle (max 15 s).
- **SSRF protection is mandatory:** see [08 §4](08-security-privacy.md).

### `scan-to-pdf` — client (phone) + relay
- Desktop shows a QR code with a one-time session URL (`/scan/{token}`, valid 10 min).
- The phone opens it, uses the camera (`getUserMedia`), and jscanify detects the page edges and applies perspective correction. The user captures pages, and they are sent over WebSocket through the API relay (memory only, never written to disk).
- The desktop assembles the PDF with pdf-lib. An optional "make searchable" button sends it to `ocr`.

## Convert from PDF

### `pdf-to-word` — server · queue `office`
- **Engine:** pdf2docx (copyleft path), in its own process. Pages that are scans go through OCR first (option `languages`).
- **Scanned pages:** OCR text is invisible, and pdf2docx and LibreOffice both skip or misplace invisible text. So we make it visible and drop the page picture (`textlayer.py`). Photos on scanned pages are lost.
- **Permissive fallback:** LibreOffice PDF import → docx (poorer layout; the result is labelled "basic mode"). It also runs if pdf2docx fails on any page, because by default pdf2docx would drop that page silently.
- **AC:** paragraphs, bold/italic, simple tables and images survive on the corpus.

### `pdf-to-powerpoint` — server · queue `office`
- One slide per page. The slide size comes from the page aspect ratio. Background = page render (150 dpi) **with text removed**, plus editable text boxes from the extracted text spans (position, size, font size). Mode "image only" is a fallback.

### `pdf-to-excel` — server · queue `office`
- **Engine:** Docling table extraction → one sheet per table (`Page3_Table1`). An option merges tables with the same header across pages. pdfplumber is the fallback.
- Scanned input → OCR first.

### `pdf-to-jpg` — hybrid
- **Mode "pages":** pdf.js renders each page in the browser at the chosen dpi (72/150/300), then JPG/PNG, ZIP if there are many. Server fallback for files over 200 pages.
- **Mode "extract images":** server (pikepdf) extracts embedded images in their original format.

### `pdf-to-pdfa` — server · queue `pdf`
- **Engine:** Ghostscript `-dPDFA=2 -dPDFACompatibilityPolicy=1` with an sRGB ICC profile, or OCRmyPDF `--output-type pdfa-2 --skip-text`. Validate with **veraPDF** and include the validation report.
- **Levels:** PDF/A-1b, 2b (default), 3b.

### `pdf-to-markdown` — server · queue `office`
- **Engine:** Docling `export_to_markdown()`. Keeps headings, lists, tables and links. Images are optional (exported to a ZIP with relative links).

## Edit

### `edit` — Edit PDF · client
- pdf.js renders a page and a Konva layer sits on top. Tools: text (font, size, color), image, rectangle/ellipse/line/arrow, freehand pen, highlight, whiteout box.
- **Save:** flatten Konva objects into page content with pdf-lib (text drawn with embedded fonts, so it stays selectable).
- **Out of scope:** editing existing text runs.

### `page-numbers` — client
- Position (6 spots), start number, page range, format (`{n}`, `{n} of {total}`, `Page {n}`), font, size, margin, skip first page.

### `watermark` — client
- Text or image. Opacity, rotation, position (9-grid or tiled), layer (over/under content), page range.
- Note in the UI: a watermark can be removed with editing tools. For tamper evidence, use Sign.

### `forms` — PDF Forms · hybrid
- **Fill** (client): pdf-lib reads the AcroForm and renders inputs over the preview. Option: flatten after filling.
- **Create** (client): drag text field, checkbox, radio, dropdown and signature field onto pages.
- **Auto-detect** (server, `ai` queue): commonforms/FFDNet proposes fields, and the user accepts or edits them in the Create UI.

## Security

### `protect` — server · queue `pdf`
- pikepdf `Encryption(owner=…, user=…, R=6)` (AES-256). Permissions: printing, copying, editing.
- Passwords are never logged and never stored. They are a job option held in memory only (the worker zeroes the field after use).

### `unlock` — server · queue `pdf`
- Requires the correct password. **No brute force, no cracking**: this is an explicit policy and the UI says so.
- Owner-password-only PDFs (opening needs no password, but there are restrictions): the restrictions are removed when the user confirms they have the right to do so.

### `sign` — Sign PDF · hybrid
- **Visual signature (client):** draw (signature_pad), type (pick a script font) or upload an image, then place it on the page with pdf-lib. Also initials, date and name text.
- **Digital signature (server, optional):** pyHanko PAdES-B-B with a user-uploaded PKCS#12 certificate, or a Quire self-signed certificate (labeled "not trusted by Adobe Reader"). The certificate password stays in memory only.
- **Request from others (Phase 5):** signed-in user creates a request; signers get a unique link (email optional through self-hosted SMTP); audit trail PDF appended.

### `redact` — server · queue `pdf`
- **The UI** (Konva) marks boxes manually or by search (text/regex), with PII suggestions from the agent ([12](12-agentic-ai.md)).
- **Engine:** PyMuPDF `add_redact_annot` + `apply_redactions(images=PDF_REDACT_IMAGE_PIXELS)`. This **removes the underlying text, vectors and image pixels**. Also strips metadata, annotations, attachments, JavaScript and hidden layers on request.
- **Permissive build:** rasterize the redacted pages (removes everything, loses text selectability on those pages).
- **AC (critical):** after redaction, text extraction with *three different libraries* finds none of the redacted strings. This is part of CI.

### `compare` — client
- **Text diff:** pdf.js extracts text per page, jsdiff word-level diff, with highlights rendered over both previews and synced scrolling.
- **Visual diff:** render both pages at the same dpi and run pixelmatch to make an overlay heatmap.
- The summary panel lists changes per page, and clicking one scrolls to it.

## Intelligence

### `summarize` — AI Summarizer · server · queue `ai`
- Docling → chunks → map-reduce summarization with the local LLM (Ollama). Length: short/medium/detailed. Output: key points with **page citations** (from chunk metadata).
- **No LLM available:** extractive TextRank (sumy) with the label "basic summary".
- Guardrails: see [12 §4](12-agentic-ai.md).

### `translate` — Translate PDF · server · queue `ai`
- **Primary:** BabelDOC with an OpenAI-compatible base URL pointing at local Ollama.
- **Fallback:** block-level translation with Argos Translate (offline NMT), re-inserted with PyMuPDF `insert_htmlbox` (auto font-shrink to fit the original block).
- **AC:** page count and image positions are unchanged; no text overflows its block.

---

## Agentic tools (detail in [12](12-agentic-ai.md))

| id | Summary |
|----|---------|
| `chat` | RAG over uploaded PDFs, with answers cited by page |
| `agent` | Natural-language goal → validated workflow plan → run |
| `inspect` | File triage (scanned? encrypted? forms? size?) → tool suggestions |
| `pii-scan` | Finds PII and returns proposed redaction boxes (never redacts on its own) |
