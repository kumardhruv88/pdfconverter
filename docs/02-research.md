# 02 — Research notes

How do existing open-source PDF suites work, and which free engines do the hard parts? This research was done on 2026-12-20. Re-check licenses before each release, because they change.

## 1. Reference projects

### Stirling-PDF (server-side model)
- Self-hosted PDF platform with 50+ tools, available as a web UI, desktop client and REST API, and usually run from its Docker image.
- **Architecture:** a SPA front end calls annotation-driven Java controllers. A *pipeline* controller chains tools through a loopback client, and external engines run through a `ProcessExecutor`. **OCRmyPDF, qpdf and LibreOffice do the heavy lifting.** PDF.js and pdf-lib are used in the browser.
- The developer guide covers architecture, task management, exception handling, i18n and encryption.
- **Licensing is open-core** (sources disagree on the details). Check the official LICENSE before reusing anything.
- **Lessons for us:**
  1. Wrapping battle-tested CLI engines beats writing PDF internals.
  2. A pipeline that chains tools is a core feature, not an extra.
  3. A REST API for every tool makes automation and MCP easy later.

### BentoPDF (client-side model)
- A privacy-first, **fully client-side** toolkit that is hostable as static files. Files never leave the device. It is positioned as an alternative to Smallpdf, iLovePDF, Acrobat and Sejda, and has about 16k GitHub stars.
- It uses pdf-lib in the browser and loads **WASM builds of PyMuPDF, Ghostscript and CPDF** at runtime for heavier jobs.
- Dual-licensed: AGPL-3.0, or commercial.
- **Lessons for us:**
  1. Most organize/edit tools need no server at all.
  2. WASM Ghostscript and PyMuPDF exist, but they are big downloads (tens of MB) and slow on phones. We keep those jobs on the server and stay client-only for the light tools. See [ADR-0001](adr/0001-hybrid-client-server.md).

### Synthesis: our hybrid
Use BentoPDF's idea for the light tools (no upload) and Stirling's idea for the heavy tools (a sandboxed server with CLI engines). Add what neither has: an agentic layer with RAG, MCP and guardrails.

## 2. Engine research

### Office ↔ PDF
- **LibreOffice headless** (`soffice --headless --convert-to pdf`) is the standard free path for doc/xls/ppt → PDF.
- **Cold start is the problem.** Each `soffice` run loads LibreOffice, converts one file and exits. **unoserver** (MIT) keeps a warm LibreOffice process and takes conversions over UNO, so we use it in the worker.
- **Fidelity varies with real-world files.** Keep a corpus of tricky documents and test against it.

### PDF → Word
- **pdf2docx** is GPL-3.0, built on PyMuPDF, and rule-based, so layout conversion is not 100%. Its PyPI page says it is **no longer actively maintained by Artifex**.
- **pdf2docx-plus** is a fork with stability fixes, a typed API and optional ML layout/OCR backends. It is the candidate if upstream rots.
- Decision: pdf2docx behind an adapter, with OCR preprocessing for scanned input. Track the fork.

### PDF → Markdown / tables → Excel
- **Docling** (IBM Research, MIT code) converts PDFs to Markdown/JSON. Its TableFormer model recovers table structure, and `export_to_dataframe()` returns pandas DataFrames. **Bundled models have their own licenses, so check them.**
- It is used for: PDF → Markdown, PDF → Excel (tables → openpyxl), and the RAG chunker (structure-aware chunks).
- Fallback for simple text tables: pdfplumber (MIT).

### Low-level PDF manipulation
- **pikepdf** (MPL-2.0, wraps qpdf) handles repair, encryption, linearization and object streams. Its wheels bundle qpdf and libjpeg-turbo.
- **PyMuPDF** is **AGPL** or commercial (Artifex). It is the best tool for true redaction, text extraction with positions, and rendering, and it is isolated behind an adapter ([ADR-0002](adr/0002-license-strategy.md)).
- **pypdfium2** (Apache-2.0 / BSD-3) is the permissive alternative for rendering and text extraction.

### Translation with layout
- **PDFMathTranslate** keeps layout through a pipeline of layout detection → split → translate → re-render.
- **BabelDOC** uses an intermediate representation that separates layout from content. PDFMathTranslate-next is built on it. It can call any **OpenAI-compatible** endpoint, which means it can call a local Ollama server. *Its license and fully offline operation still need checking.*
- Plan: BabelDOC pointed at local Ollama. Fallback: our own block-level translate-and-reflow with PyMuPDF plus Argos Translate (offline NMT).

### Form field detection
- **CommonForms / FFDNet** treats form-field detection as object detection (text input, choice button, signature) with YOLO11 models at 1216 px. It reports AP > 80 and can find checkboxes. It is installable with pip and has a CLI.
- **License check needed:** YOLO11 comes from Ultralytics, which is AGPL. Treat it as a copyleft engine.

## 3. Free AI building blocks (for doc 12)

| Need | Choice | Why |
|------|--------|-----|
| Local LLM runtime | **Ollama** (MIT) | Simple API that is OpenAI-compatible and runs on CPU. A GPU is optional. |
| Chat model | A 3–8B open-weight instruct model with an OSI-style license (Apache-2.0/MIT) | Fits in 8 GB of RAM. **Pick and pin the exact model when building, and check its license.** |
| Embeddings | `nomic-embed-text` via Ollama, or `BAAI/bge-small-en-v1.5` via fastembed | Free, small, good retrieval quality. Check the model license when pinning. |
| Vector store | **pgvector** in the Postgres we already run | No extra service. |
| MCP | Official **MCP Python SDK** (FastMCP) | Standard way to expose our tools to AI clients. |
| PII detection | **Microsoft Presidio** (MIT), with a regex fallback | Runs locally. |

## 4. Key takeaways that shaped the design

1. **Hybrid runtime.** About 15 of the 31 tools run fully in the browser.
2. **Engines are plugins.** Every engine sits behind an adapter interface, which allows license swaps, fallbacks and A/B fidelity tests.
3. **Warm pools for slow engines:** unoserver for LibreOffice, a persistent Ollama process for the LLM.
4. **A pipeline is first-class.** Workflows, the agent and MCP all run through the same job/step model.
5. **Fidelity corpus.** Every conversion engine is regression-tested on a fixed set of nasty files.

## Sources

- [Stirling-PDF (GitHub)](https://github.com/Stirling-Tools/Stirling-PDF) · [Request-to-pipeline source tour](https://pyshine.com/Stirling-PDF-Request-to-Pipeline-Source-Tour/) · [Docker Hub](https://hub.docker.com/r/stirlingtools/stirling-pdf)
- [BentoPDF README](https://raw.githubusercontent.com/alam00000/bentopdf/main/README.md) · [It's FOSS review](https://itsfoss.com/bentopdf/) · [dev.co overview](https://dev.co/devops/open-source/bentopdf)
- [unoserver](https://www.github.com/unoconv/unoserver) · [office-headless](https://www.github.com/scivision/office-headless) · [LibreOffice + Python conversion](https://tariknazorek.medium.com/convert-office-files-to-pdf-with-libreoffice-and-python-a70052121c44)
- [pdf2docx (PyPI)](https://pypi.org/project/pdf2docx/) · [pdf2docx-plus](https://pypi.org/project/pdf2docx-plus/)
- [Docling technical report](https://arxiv.org/html/2408.09869v5) · [Docling GitHub](https://github.com/DS4SD/docling) · [IBM Docling](https://ibm.com/products/docling)
- [pikepdf](https://github.com/pikepdf/pikepdf) · [PyMuPDF licensing / comparison](https://pymupdf.readthedocs.io/en/latest/about.html)
- [PDFMathTranslate paper](https://arxiv.org/html/2507.03009v2) · [BabelDOC](https://github.com/BeringLab/BabelDOC) · [PDFMathTranslate-next](https://github.com/PDFMathTranslate/PDFMathTranslate-next)
- [CommonForms paper](https://arxiv.org/html/2509.16506v1) · [commonforms GitHub](https://github.com/jbarrow/commonforms)
