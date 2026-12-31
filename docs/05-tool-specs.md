# 05 — Tool specifications

One build card per tool. `id` matches `packages/tool-registry/tools.json`. **AC** = acceptance criteria, which are tested against the corpus in `apps/backend/tests/corpus/` (see [09](09-dev-guide.md#test-corpus)).

Shared rules for every tool:
- Encrypted input → error `PDF_ENCRYPTED` → the web app asks for the password, **unlocks the file in the browser**, and runs again with the plain copy. The password is never sent to the server. API and MCP clients run `unlock` first.
- Output name: `<input-stem>_<tool-suffix>.<ext>` (e.g. `report_compressed.pdf`). Batch output → `quire_<tool>_<n>-files.zip`.
- Preserve metadata (title, author) unless the tool's purpose is to change it. Set `Producer` to `Quire`.

---

## Organize

### `merge` — Merge PDF · client
- **Engine:** our own page copier on pdf-lib (`copy-pages.ts`), shared with split and organize. It keeps links, form fields and bookmarks between the copied pages and takes nothing else along. A bookmark to a page that was left out goes too, because its title tells what was there; the ones below it move up.
- **Options:** file order (drag), `addBlankForOdd` (bool, for duplex printing).
- **Edge cases:** mixed page sizes (keep them as they are); form fields with the same names in two files (rename with a `_n` suffix to avoid merged fields).
- **AC:** 2–50 files; page count = sum of inputs; text stays selectable.

### `split` — Split PDF · client
- **Modes:** `ranges` ("1-3, 5, 8-"), `every` (N pages), `extract` (selected pages → one file), `size` (each part at most X MB; it writes parts of different lengths and closes in on the longest that fits. A single page that is larger gets its own file).
- **Output:** one PDF, or a ZIP if there is more than one.
- **AC:** the range parser rejects overlaps and out-of-bounds input with an inline error.

### `organize` — Organize PDF · client
- Thumbnail grid: drag pages (mouse) or use the buttons (keyboard, touch), delete, rotate per page, duplicate, insert blank pages. Pages of several PDFs share one grid; a coloured number shows which file a page is from.
- **AC:** reordering works with the keyboard alone.

### `rotate` — Rotate PDF · client
- Per page or all; 90/180/270. Multiple files. Sets `/Rotate` (lossless, no re-render).

### `crop` — Crop PDF · client
- Draw a crop box on a preview, apply to all pages or a page range. Sets `CropBox`.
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
- **Engine:** unoserver `convert --convert-to pdf`. Excel option: `fitToPage` puts each sheet on one page (LibreOffice's `SinglePageSheets`).
- **Accepts:** doc, docx, odt, rtf, txt / ppt, pptx, odp / xls, xlsx, ods, csv.
- **Fonts:** the image bundles fonts with metrics compatible with MS core fonts (Liberation, Carlito, Caladea) plus Noto for scripts. Missing fonts are the #1 cause of fidelity bugs.
- **Macros:** disabled (`MacroSecurityLevel` high). Never execute document macros.
- **AC:** the corpus documents render with the same page count as the reference PDF ±1.

### `jpg-to-pdf` — client
- jpg, png, webp, gif (first frame), bmp. HEIC, TIFF and Photoshop files become a JPG first.
- **Options:** orientation (auto/portrait/landscape), page size (fit image, A4, Letter), margin (0/small/big), one PDF vs one per image.
- Honor EXIF orientation. Embed JPEGs as-is (no recompression).

### `html-to-pdf` — server · queue `render`
- **Engine:** WeasyPrint in its own process. It does not run JavaScript, so pages that build themselves in the browser come out empty or incomplete.
- **Input:** a public URL or an uploaded `.html` file (images it links to must be public URLs or `data:`). Options: page size, landscape, print or screen CSS. A page's own `@page` size wins.
- **SSRF protection is mandatory:** see [08 §4](08-security-privacy.md).

### `scan-to-pdf` — client
- Open the page on a phone and take pictures (`<input capture>`), or add photos. Each one becomes a page.
- Looks: *clean* evens out shadows and keeps colour, *black-and-white* is for text, *original* changes nothing (`scan-look.ts`).
- **Straightening:** the sheet's corners are found in each picture (`page-quad.ts`, no OpenCV) and can be dragged or moved with the arrow keys. A sheet on a background of the same brightness is not found: set the corners by hand, or use the whole picture.
- **From a phone:** the desktop shows a QR code, the phone opens `/scan/`, and pictures arrive one by one, encrypted end to end ([08 §5](08-security-privacy.md)). Needs the server and https.

## Convert from PDF

### `pdf-to-word` — server · queue `office`
- **Engine:** pdf2docx (copyleft path), in its own process. Pages that are scans go through OCR first (option `languages`).
- **Scanned pages:** OCR text is invisible, and pdf2docx and LibreOffice both skip or misplace invisible text. So we make it visible and drop the page picture (`textlayer.py`). Photos on scanned pages are lost.
- **Permissive fallback:** LibreOffice PDF import → docx (poorer layout; the result is labelled "basic mode"). It also runs if pdf2docx fails on any page, because by default pdf2docx would drop that page silently.
- **AC:** paragraphs, bold/italic, simple tables and images survive on the corpus.

### `pdf-to-powerpoint` — server · queue `office`
- One slide per page, sized like the first page. Background = page render (150 dpi) **with text removed**, plus one editable text box per line (position, size, colour, bold/italic). Mode `image` keeps the page as a picture.
- Scanned pages go through OCR first (option `languages`), and then the slide has the text without the scan.

### `pdf-to-excel` — server · queue `office`
- **Engine:** pdfplumber → one sheet per ruled table (`Page3_Table1`). `mergeSameHeader` joins a table that continues on the next page. Without ruled tables, each page becomes a sheet with columns split at wide gaps (`Page3_Text`).
- Plain numbers become numbers. Codes with leading zeros and anything starting with `=` stay text, so a PDF can't plant a formula.
- Scanned input → OCR first. Ruled lines that are part of the scan are not seen, so scans use the gap method.

### `pdf-to-jpg` — hybrid
- **Mode "pages":** pdf.js renders each page in the browser at the chosen dpi (72/150/300), then JPG/PNG, ZIP if there are many. Server fallback for files over 200 pages.
- **Mode "extract images":** server (pikepdf) extracts embedded images in their original format.

### `pdf-to-pdfa` — server · queue `pdf`
- **Engine:** OCRmyPDF `--output-type pdfa-N` with OCR switched off (Ghostscript does the conversion). If the result doesn't declare the requested level, the job fails with `PDFA_FAILED`.
- **Levels:** PDF/A-1b, 2b (default), 3b. The result is not checked by an independent validator yet: veraPDF needs Java, so it is planned as a CI check.

### `pdf-to-markdown` — server · queue `office`
- **Engine:** pdfplumber with our own layout rules: headings by font size, lists, bold lines, ruled tables, paragraphs joined across lines. Multi-column pages and links are not handled yet.
- `images` also exports the pictures and adds relative links at the end of each page.

## Edit

### `edit` — Edit PDF · client
- pdf.js renders a page and our own editor sits on top. Tools: text (font, size, color), image, rectangle/ellipse/line/arrow, freehand pen, highlight, whiteout box.
- **Save:** objects are drawn into the page content with pdf-lib. Latin text uses the standard PDF fonts and stays selectable; other scripts are placed as a sharp picture.
- **Out of scope:** editing existing text runs.

### `page-numbers` — client
- Position (6 spots), start number, page range, format (`{n}`, `{n} of {total}`, `Page {n}`), size, skip first page.

### `watermark` — client
- Text or a logo, opacity, rotation, position (centre, tiled, top, bottom), page range. Placed on the page as it is displayed and sized to fit. Letters outside Latin are drawn by the browser as a picture.
- Note in the UI: a watermark can be removed with editing tools. For tamper evidence, use Sign.

### `forms` — PDF Forms · client
- **Fill:** pdf-lib reads the AcroForm; the fields are listed next to a preview of the page. Option: lock the answers (flatten).
- Letters outside Latin are kept as field values and drawn by the PDF reader. They can't be flattened yet, and the tool says so.
- **Add fields:** text, paragraph, tick box and dropdown, placed on the page by hand.
- **Find fields** looks for writing lines, boxes and table cells in the rendered page (`detect-fields.ts`, rules and no model) and names them after the text beside them. The user checks them before saving. Dotted lines and fields without any line are not found.

## Security

### `protect` — server · queue `pdf`
- pikepdf `Encryption(owner=…, user=…, R=6)` (AES-256). Options: allow printing, copying and editing (editing includes comments, form fields and page changes).
- Passwords are never logged and never stored. They are a job option held in memory only (the worker zeroes the field after use).

### `unlock` — server · queue `pdf`
- Requires the correct password. **No brute force, no cracking**: this is an explicit policy and the UI says so.
- Owner-password-only PDFs (opening needs no password, but there are restrictions): the restrictions are removed when the user confirms they have the right to do so.

### `sign` — Sign PDF · client
- **Visual signature (client):** draw, type (pick a script font) or upload an image, then place it on the page with pdf-lib. Also initials, date and name text.
- **Digital signature (client, optional):** PAdES B-B (`certificate.ts`, node-forge) with the user's .p12/.pfx file, or a one-time certificate that shows changes but proves no identity. First planned with pyHanko on the server; it runs in the browser so the **private key is never uploaded**. CI checks the signatures with OpenSSL.
- **Limits:** RSA certificates only. One signature per file: a PDF that is already signed is refused, because saving would break the first one. No timestamp server and no long-term validation (B-T, B-LT), as both need outside services.
- **Request from others (client):** the sender names up to 10 people and marks who signs where. The request is stored **inside the PDF** (`sign-request.ts`), so it needs no account, server or email service. The file goes from person to person; each opens it in Sign, sees only their own places and passes it on. After the last one the request is removed from the file.
- **Limits of requests:** everyone signs the same file, one after the other: two people signing copies at the same time get two different files. Quire does not check who opens the file, and there is no audit trail. A certificate can be added by the last person only. Splitting or reordering the file drops the request.

### `redact` — server · queue `pdf`
- **The UI** marks boxes by drawing, and removes words or patterns by search (text/regex), with PII suggestions from the agent ([12](12-agentic-ai.md)).
- **Engine:** PyMuPDF `add_redact_annot` + `apply_redactions(images=PDF_REDACT_IMAGE_PIXELS)`. This **removes the underlying text, vectors and image pixels**. Thumbnails always go; metadata, attachments and JavaScript go with `stripMetadata` (default). Comments, form fields and bookmarks that contain a match are removed too.
- **Scans** are read with OCR before a search, otherwise nothing would be found and it would look like success.
- **Self-check:** the output is opened and searched again; leftovers fail the job (`REDACTION_INCOMPLETE`). Drawings under a drawn box go completely, even the parts outside it.
- **Permissive build (planned):** rasterize the redacted pages (removes everything, loses text selectability on those pages).
- **AC (critical):** after redaction, text extraction with *three different libraries* finds none of the redacted strings. This is part of CI.

### `compare` — client
- **Text:** word-level comparison of the whole text (Myers, `diff.ts`), so a moved page break is not a change. Very different documents are compared page by page instead.
- **Look:** the same page of both files is rendered at the same width and squares that differ are marked.

## Intelligence

### `summarize` — AI Summarizer · client, optional server model
- **Default, on the device:** picks the key sentences word for word with **page numbers**. The result says it was not written by an AI model.
- **With a server model** (`QUIRE_LLM_MODEL`) the user can opt in: the text, not the file, goes to `POST /ai/summarize`, which takes notes per part and then summarizes the notes. Lines the document does not support are dropped.

### `translate` — Translate PDF · server · needs a local model
- PyMuPDF reads the text blocks, the model behind `QUIRE_LLM_BASE_URL` translates them in batches, and `insert_htmlbox` writes them back into the same box, shrinking the text if needed. 18 target languages.
- **Checks per block:** a translation that loses or changes a number, or is empty or far too long, is not used. That block stays in the original language, and the result says how many did. If too many fail, the job ends with `TRANSLATION_FAILED`.
- Scans go through OCR first. Sideways text and text inside pictures stay as they are.
- **Without a model the tool is not offered.** There is no basic version that would be honest. Not yet run with a real model.

---

## Agentic tools (detail in [12](12-agentic-ai.md))

| id | Summary |
|----|---------|
| `chat` | Finds the passages that answer a question, on the device. With a server model the user can opt in to written answers cited by page |
| `agent` | Natural-language goal → validated workflow plan → run |
| `inspect` | File triage (scanned? encrypted? forms? size?) → tool suggestions |
| `pii-scan` | Finds emails, phone, card, bank and ID numbers on the device. In Redact, the picked ones become words to remove (never redacts on its own). Names and addresses are not detected |

## Images

Code: `apps/web/src/lib/image` (`pixels.ts` maths, `canvas.ts` reading and writing, `paint.ts` drawing, `vision.ts` models, `run.ts` the tools). Everything except `html-to-image` runs in the browser. The preview and the finished file use the same drawing code.

- **Files:** JPG, PNG, WebP, GIF, BMP, HEIC (libheif), TIFF (first page, utif2), Photoshop (the finished picture, ag-psd), and SVG for some tools. HEIC is saved as JPG, TIFF and Photoshop as PNG. Camera RAW files are not supported. Writing a picture again drops its hidden data, such as the place it was taken.
- **GIF:** resize, crop, rotate, watermark, caption and compress keep the animation, with our own reader (`gif-read.ts`).
- **Limit:** 100 million pixels, half of that for the result of `upscale-image`.

| Tool | How |
|------|-----|
| `compress-image` | JPG and WebP at quality 45, 70 or 85. PNG gets a palette (`smallPng`). SVG loses comments and editor data. A result that is not smaller is thrown away and the original kept |
| `resize-image` | Percent or pixels, shrunk in steps of a half. SVG only gets a new size |
| `crop-image`, `rotate-image` | Free or fixed shapes; all, wide or upright pictures |
| `image-to-jpg`, `jpg-to-image` | JPG on white. PNG, WebP, GIF, or several pictures as one animated GIF (up to 1200 pixels) |
| `edit-image` | Light, contrast, colour, warmth, looks, text, stickers, frame |
| `upscale-image` | Lanczos and sharper edges. **Not an AI model:** it adds no detail that is not there |
| `watermark-image`, `meme` | Text or logo; captions at the top and bottom |
| `remove-background` | Magic Touch finds the object at a tapped point. More taps add or remove parts. Works for one thing at a time, fine hair is not exact |
| `blur-faces` | BlazeFace looks at the whole picture and overlapping parts. The person checks and adds boxes. The area is reduced to about 7 dots across, so it can't be restored. **Faces from the side or far away can be missed**, which is why the tool asks for a check |
| `html-to-image` | `html-to-pdf` on the server, then one picture per A4 or Letter page in the browser |

**Models:** `@mediapipe/tasks-vision` is pinned to 0.10.21. Later releases report usage to Google, and a test fails if such a version gets in. The library and both models (about 16 MB, loaded on first use) come from our own site.
