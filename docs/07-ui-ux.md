# 07 — UI/UX design

We match the reference product's **features, not its look**. The reference is a white grid of 30+ colored cards under a red header, where you pick a tool first and add the file second. Quire turns that around: **file first, tool second**. The design is a calm "desk" rather than a catalog.

## 1. Design principles

1. **Start from the file.** The home page is a desk you drop files onto. Quire inspects them and offers the 4–6 tools that make sense, with the full library one keystroke away.
2. **Show the document, always.** Every tool works over a live preview of the pages, not a blank upload box.
3. **One primary action per screen.** It is always bottom-right on desktop and a sticky bottom bar on mobile.
4. **Say where the file goes.** Every tool shows a *runs on your device* or *processed on our server, deleted in 1 h* badge.
5. **Keyboard is first-class.** ⌘K / Ctrl+K opens the command palette, `/` searches tools, and Organize/Merge support arrow-key page moves.

## 2. Visual language

| Token | Value | Use |
|-------|-------|-----|
| `--paper` | `#F5F2EA` | App background (warm off-white, like paper) |
| `--sheet` | `#FFFFFF` | Cards, previews |
| `--ink` | `#16181D` | Text, primary buttons |
| `--ink-2` | `#5A5F6B` | Secondary text |
| `--rule` | `#E3DED3` | Hairlines (1 px), no heavy shadows |
| `--accent` | `#2F5DFF` (cobalt) | Focus rings, links, progress |
| `--ok` / `--warn` / `--danger` | `#1F8A5B` / `#B7791F` / `#C2410C` | Status |
| Dark mode | `--paper #111317`, `--sheet #181B21`, `--ink #ECEAE4` | Same structure, auto by `prefers-color-scheme` |

**Category colors** are muted inks, used only as a 3 px left rule and in the icon tint, never as full-color tiles:
Organize `#6B5B95` · Optimize `#3C7A5A` · Convert `#2F6690` · Edit `#9A5B2E` · Security `#7A3B3B` · Intelligence `#4A4AB8`.

**Type:** *Instrument Serif* for display headlines (gives an editorial, paper feel), *Instrument Sans* for UI, and *JetBrains Mono* for sizes, page counts and shortcuts. All are self-hosted.

**Shape & motion:** 10 px radius on sheets and 999 px on chips. Pages "settle" onto the desk with a 180 ms ease-out. `prefers-reduced-motion` turns all motion off.

**Icons:** Lucide line icons at 1.5 px stroke, tinted with the category ink. We don't use the reference site's two-square arrow icons.

## 3. Information architecture

```
/                     Desk (drop zone + suggestions + recent tools)
/tools                Library: searchable, filter chips by category, list/grid toggle
/tools/[id]           Tool workspace (one static page per tool, good for SEO)
/workflows            Saved workflows + builder
/chat                 Chat with PDFs (RAG)
/agent                "Tell Quire what you need" (also embedded on the Desk)
/scan/[token]         Phone capture page
/privacy /licenses /about
```

## 4. Key screens

### 4.1 Desk (home)
```
┌───────────────────────────────────────────────────────────────────────┐
│ Quire            Tools  Workflows  Chat           ⌘K  [Sign in]       │
├───────────────────────────────────────────────────────────────────────┤
│                                                                       │
│   Drop a PDF, Office file or image anywhere.                          │  ← serif headline
│   ┌─────────────────────────────────────────────────────────────┐     │
│   │  ⤓  Drop files · browse · paste · from URL                  │     │
│   └─────────────────────────────────────────────────────────────┘     │
│   ✦ Or tell Quire: "merge these and number the pages"    [→]          │  ← agent input
│                                                                       │
│   Popular   Merge · Compress · PDF→Word · Sign · OCR · JPG→PDF        │  ← chips
│                                                                       │
│   ── Library ──────────────────────────────────────────────────────   │
│   Organize │ Merge  Split  Organize  Rotate  Crop                     │  ← dense rows,
│   Optimize │ Compress  Repair  OCR                                    │    not big cards
│   Convert  │ Word→PDF  PPT→PDF  …                                     │
│   …                                                                   │
└───────────────────────────────────────────────────────────────────────┘
```
After a drop, the desk shows the file as a sheet (thumbnail, pages, size) and an **Inspector strip**: *"Scanned, 24 pages, 38 MB → Make searchable · Compress · Split"*. This comes from `/inspect`, or a client heuristic for small files.

### 4.2 Tool workspace (one layout for every tool)
```
┌ Files ─────┬──────────── Preview ─────────────────┬── Options ───────┐
│ ▣ a.pdf    │                                      │ Compression      │
│ ▣ b.pdf    │      [ page thumbnails / canvas ]    │ ○ Extreme        │
│ + Add      │                                      │ ● Recommended    │
│            │                                      │ ○ Low            │
│            │                                      │                  │
│            │                                      │ 🖥 Server · 1 h   │
│            │                                      │ [ Compress → ]   │
└────────────┴──────────────────────────────────────┴──────────────────┘
```
- On mobile, the panes become tabs: Files / Preview / Options, with a sticky action bar.
- Options forms are **generated from the registry JSON Schema** with UI hints (`x-ui: "segmented" | "slider" | "page-range"`).

### 4.3 Result
- A big filename and a size delta ("38.2 MB → 6.1 MB, −84%"), **Download**, **Delete now**.
- **Continue with…** chips: the output goes straight into the next tool without re-uploading (client: kept in memory; server: artifact reference).
- **Save as workflow**: turns the steps from this session into a workflow.

### 4.4 Agent panel
- The user types a goal, and Quire shows the **plan as editable step cards** (tool + options) with the reasons and any warnings ("Protect needs a password, you'll enter it when running").
- **Nothing runs until the user presses Run.** The steps can be edited like a normal workflow.

### 4.5 Chat with PDF
- Split view: the PDF on the left, chat on the right. Each answer ends with citation chips `[p. 12]`. Clicking one scrolls the PDF and highlights the source span.
- When retrieval finds nothing relevant, Quire says so instead of guessing (an output guardrail).

## 5. States & copy

| State | Copy pattern |
|-------|-------------|
| Empty | "Drop files here." No mascots. |
| Busy | "Compressing… page 12 of 40". Queue: "3 jobs ahead of you, about 20 s". |
| Error | Plain cause + one fix: "This PDF is password-protected. Enter the password to continue." |
| Privacy badge | "Runs on your device" / "Processed on our server · deleted within 1 hour" |

Microcopy is written by error code (`messages/en.json → errors.PDF_ENCRYPTED`).

## 6. Accessibility checklist
- All interactive elements reachable by Tab, and a visible 2 px cobalt focus ring.
- The drop zone is also a real `<button>` that opens a file picker.
- Thumbnails have `alt="Page 3 of 24"`. Drag-reorder has a keyboard alternative and live-region announcements.
- Contrast ≥ 4.5:1 (check `--ink-2` on `--paper`).
- Signature: typed and uploaded options exist for people who can't draw.

## 7. Performance budget
- Home page JS ≤ 120 KB gzipped (pdf.js and pdf-lib are lazy-loaded when a tool opens).
- pdf.js worker and fonts are cached by a service worker, so client tools work offline after the first visit.
