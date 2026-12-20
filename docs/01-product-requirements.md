# 01 — Product requirements

| | |
|---|---|
| **Status** | Draft v1 (2026-12-20) |
| **Owner** | Engineering lead |
| **Reference product** | iLovePDF-style online PDF suite (feature parity is the goal; UI and system design are our own) |

## 1. Problem

People need to do small, frequent jobs on PDFs: merge two files, shrink one for an email, turn a scan into searchable text, sign a contract. The existing online suites solve this well, but:

- they upload every file to a third-party server, even for jobs a browser can do alone;
- free tiers are rate-limited and push sign-ups;
- they can't be self-hosted inside a company network.

## 2. Vision

A free, self-hostable PDF workspace with the full set of everyday tools. It is **private by default**: browser-side processing wherever possible, and server files deleted within an hour. It has a calmer, faster UI that starts from *your file* rather than from a wall of tool cards.

## 3. Personas

| Persona | Need | What wins them |
|---------|------|----------------|
| **Student / casual user** | Merge notes, compress for upload limits, JPG→PDF | No sign-up, no limits, works on phone |
| **Office worker** | Office↔PDF, sign, page numbers, watermark | Fidelity of Word/Excel conversion; speed |
| **Privacy-sensitive pro** (legal, HR, health) | Redact, protect, sign, compare | Files never leave the browser; real redaction |
| **IT admin** | Give staff a PDF tool without sending data to a SaaS vendor | `docker compose up` on their own server |
| **Power user** | Same 4 steps every week | Saved Workflows |

## 4. Scope: the tool catalog (31 tools + Workflows)

Categories are ours, not the reference site's. Runtime: **C** = browser, **S** = server, **H** = browser first, server fallback.

### Organize
| Tool | What it does | Runtime | Phase |
|------|--------------|---------|-------|
| Merge PDF | Combine PDFs in a chosen order | C | 1 |
| Split PDF | By ranges, every N pages, or extract selected pages | C | 1 |
| Organize PDF | Reorder, delete, duplicate, insert blank or other-PDF pages | C | 1 |
| Rotate PDF | Rotate selected or all pages, multiple files | C | 1 |
| Crop PDF | Crop margins or a drawn area, one page or all | C | 2 |

### Optimize
| Tool | What it does | Runtime | Phase |
|------|--------------|---------|-------|
| Compress PDF | Reduce size with 3 levels | S | 1 |
| Repair PDF | Recover damaged or corrupt PDFs | S | 2 |
| OCR PDF | Make scanned PDFs searchable (100+ languages) | S | 2 |

### Convert to PDF
| Tool | Runtime | Phase |
|------|---------|-------|
| Word to PDF (doc, docx, odt, rtf) | S | 1 |
| PowerPoint to PDF (ppt, pptx, odp) | S | 1 |
| Excel to PDF (xls, xlsx, ods, csv) | S | 1 |
| JPG to PDF (jpg, png, webp, heic*) | C | 1 |
| HTML to PDF (URL or pasted HTML) | S | 3 |
| Scan to PDF (phone camera → desktop session) | C | 4 |

\*HEIC decoding in the browser needs a WASM decoder; see tool specs.

### Convert from PDF
| Tool | Runtime | Phase |
|------|---------|-------|
| PDF to Word | S | 2 |
| PDF to PowerPoint | S | 3 |
| PDF to Excel | S | 3 |
| PDF to JPG (pages → images, or extract embedded images) | H | 1 |
| PDF to PDF/A (archival) | S | 3 |
| PDF to Markdown | S | 3 |

### Edit
| Tool | Runtime | Phase |
|------|---------|-------|
| Edit PDF (add text, images, shapes, freehand) | C | 3 |
| Page numbers | C | 1 |
| Watermark (text or image; opacity, rotation, position) | C | 1 |
| PDF Forms (detect fields, create fillable fields, fill) | H | 4 |

### Security
| Tool | Runtime | Phase |
|------|---------|-------|
| Protect PDF (AES-256 password) | S | 2 |
| Unlock PDF (remove password **when the user knows it**) | S | 2 |
| Sign PDF (self-sign visually and, optionally, cryptographically) | H | 3 |
| Request signatures from others | S | 5 |
| Redact PDF (true removal of text and graphics) | S | 3 |
| Compare PDF (side-by-side text and visual diff) | C | 4 |

### Intelligence (local AI only)
| Tool | Runtime | Phase |
|------|---------|-------|
| AI Summarizer | S | 4 |
| Translate PDF (keep layout) | S | 4 |

### Agentic layer: what sets Quire apart (see [12](12-agentic-ai.md))
| Feature | What it does | Phase |
|---------|--------------|-------|
| **Chat with PDF (RAG)** | Ask questions across one or many PDFs. Answers cite page numbers and highlight the source passage. | 4 |
| **Quire Agent** | "Shrink these scans, make them searchable and password-protect them." The agent plans a tool chain, shows the plan, and runs it after one click. | 4 |
| **Smart Inbox** | Drop a file and the agent inspects it (scanned? encrypted? huge? has forms?) and suggests the next best tools. | 4 |
| **MCP server** | Every Quire tool is exposed over the Model Context Protocol, so Claude Desktop, VS Code, Cursor or any MCP client can merge, OCR or query PDFs. | 4 |
| **Guardrails** | Every AI path passes input and output guards: prompt-injection detection on document text, PII detection, grounding checks, tool allow-lists and budgets. | 4 |
| **Auto-redact suggestions** | The agent finds PII (emails, phones, IDs, card numbers) and proposes redaction boxes for the user to approve. | 5 |

### Workflows
Chain any tools (e.g. *OCR → Compress → Watermark → Protect*), save and re-run. **Phase 4.**

## 5. Functional requirements (all tools)

- **FR-1 Drop anywhere.** Files can be dropped on the home page before a tool is chosen. Quire then suggests tools that fit the file type.
- **FR-2 Multiple input sources:** device, drag-and-drop, paste (Ctrl+V), and URL (server tools only). Cloud pickers (Google Drive / Dropbox) are optional, Phase 5, and only through their free APIs.
- **FR-3 Preview first.** Every PDF tool shows page thumbnails (pdf.js) before processing.
- **FR-4 Progress.** Client tools show a progress bar. Server tools show queued → processing → done, with real progress where the engine reports it.
- **FR-5 Result page.** Download, "continue with another tool" (the output becomes the next input), and delete now.
- **FR-6 Batch.** Tools that make sense per file (compress, rotate, convert) accept up to 20 files and return a ZIP.
- **FR-7 Password-protected input.** Detect encryption and prompt for the password instead of failing.
- **FR-8 Accounts are optional.** Everything works anonymously. An account adds saved Workflows, history (metadata only, never files) and higher limits.
- **FR-9 i18n.** English at launch. All strings live in message files from day one.
- **FR-10 Mobile.** Every tool except Edit PDF and Compare is usable at 360 px wide.

## 6. Non-functional requirements

| ID | Requirement | Target |
|----|-------------|--------|
| NFR-1 | Cost | ₹0 / $0 in licenses and API fees. Hosting must run on a single free-tier VM or a self-hosted box. |
| NFR-2 | Privacy | Server files deleted ≤ 60 min after job completion. No file content in logs. No third-party trackers. |
| NFR-3 | Performance | Client merge of 2 × 10 MB PDFs < 2 s on a mid-range laptop. Server compress of 20 MB < 15 s p95. |
| NFR-4 | Limits (anonymous, configurable) | 100 MB per file, 300 MB per job, 500 pages for heavy tools |
| NFR-5 | Availability | Single-node target. Graceful "busy, try again" with queue position instead of errors. |
| NFR-6 | Accessibility | WCAG 2.2 AA; every tool usable by keyboard only |
| NFR-7 | Security | See [08](08-security-privacy.md). Untrusted files processed in sandboxed, network-less workers. |
| NFR-8 | Portability | `docker compose up` runs the whole product on one Linux machine with 4 GB RAM (AI tools need 8 GB+). |

## 7. Non-goals (v1)

- Editing existing text runs inside a PDF (true Acrobat-style text editing). Edit PDF *adds* content.
- Native mobile apps. The responsive web app is the mobile app.
- Desktop app. It may come later as a Tauri wrapper.
- Paid plans, payments, ads.
- Cracking passwords. Unlock requires the correct password.

## 8. Success metrics

- All 31 tools pass their acceptance tests in [05](05-tool-specs.md) on the reference corpus.
- 70%+ of tool runs never touch the server (client-side share).
- Median time from landing to downloaded result < 20 s for Merge.
- Lighthouse ≥ 95 on performance and accessibility for the home page and tool pages.

## 9. Open questions

1. Final product name and domain.
2. Do we offer accounts in Phase 1, or only from Phase 4 (Workflows)? *Proposal: Phase 4.*
3. Is GPU hardware available for the AI tools, or do we size for CPU-only small models? *Proposal: design for CPU and treat a GPU as a bonus.*
