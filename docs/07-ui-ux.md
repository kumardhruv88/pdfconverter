# 07 — UI/UX design

We match the reference product's **features, not its look**. The reference is a white grid of 30+ colored cards under a red header, where you pick a tool first and add the file second. Quire turns that around: **file first, tool second**, in a bright interface made of coloured paper.

## 1. Design principles

1. **Start from the file.** The home page is a desk you drop files onto. Quire inspects them and offers the 4–6 tools that make sense, with the full library one keystroke away.
2. **Show the document, always.** Every tool works over a live preview of the pages, not a blank upload box.
3. **One primary action per screen.** It is always bottom-right on desktop and a sticky bottom bar on mobile.
4. **Say where the file goes.** Every tool shows a *runs on your device* or *processed on our server, deleted in 1 h* badge.
5. **Keyboard is first-class.** ⌘K / Ctrl+K opens the command palette, `/` searches tools, and Organize/Merge support arrow-key page moves.

## 2. Visual language: coloured paper

Office paper comes in soft coloured stocks. Each tool family has its own, on a cool white page, with ballpoint blue for actions and blue-black ink for text. **Light only**: there is no dark mode.

| Token | Value | Use |
|-------|-------|-----|
| `--paper` | `#F6F8FD` | App background |
| `--sheet` | `#FFFFFF` | Surfaces people work in (`panel`) |
| `--ink` / `--ink-2` | `#1A2151` / `#565D82` | Text, secondary text |
| `--rule` | `#DCE2F2` | Borders |
| `--accent` / `--accent-strong` | `#2F49F5` / `#2038D6` | Buttons, links, focus; hover |
| `--ok` / `--warn` / `--danger` | `#0B6E4A` / `#8A5600` / `#B3361B` | Status |

**Paper stocks** (`data-stock` on an element sets `--stock` and `--stock-ink` for everything inside):

| Family | Stock | Ink |
|--------|-------|-----|
| Organize | `#E8E1FF` lilac | `#5638C2` |
| Optimize | `#D0F4E1` mint | `#0B6846` |
| Convert to PDF | `#D5EAFF` sky | `#0D5899` |
| Convert from PDF | `#CCF1F0` aqua | `#0A6165` |
| Edit | `#FFEDB0` butter | `#775000` |
| Security | `#FFDBE4` rose | `#A31C46` |
| Intelligence | `#FFDFC9` apricot | `#963B0A` |
| Images | `#E3F3B0` lime | `#4A6100` |

Every ink reads at 4.5:1 or better on its stock and on white.

**Type:** *Anek Latin* for headlines (with *Anek Devanagari* for Hindi, loaded only when needed) and *Instrument Sans* for everything else. Both are self-hosted.

**Demos** (`components/demos`) show a feature at work before a file is added: documents that merge, a chat about a lease, a workflow, two people signing, a picture being retouched. They play only while they can be seen, have a pause button, and stand still for people who ask for less motion. They are pictures: the text next to them says the same in words. **Cards rise** while they are scrolled into view (CSS scroll timelines; elsewhere they are simply there).

**Shape:** white `panel`s have a 1.25 rem radius and a soft blue shadow; coloured sheets (`folded`) have a turned-down corner. **Motion** answers what people do (press, hover, drop, result). `prefers-reduced-motion` turns it off.

**Icons:** Lucide line icons at 1.75 px, one per tool (`tool-icon.tsx`), in the ink of the family.

## 3. Information architecture

```
/                     Desk (drop zone + suggestions + recent tools)
/tools                Library: searchable, filter chips by category, list/grid toggle
/tools/[id]           Tool workspace (one static page per tool, good for SEO)
/images               Image tools, each with a drawn example
/workflows            Saved workflows + builder
/chat                 Chat with PDFs (RAG)
/agent                "Tell Quire what you need" (also embedded on the Desk)
/scan/[token]         Phone capture page
/privacy /licenses /about
```

## 4. Key screens

### 4.1 Desk (home)
```
┌───────────────────────────────────────────────────────────────┐
│ ▤ Quire   Tools  Workflows  Chat              English  Source │
├───────────────────────────────────────────────────────────────┤
│  Sort out any PDF.             ┌───────────────────┐           │
│  Merge, sign, convert…         │  live demo:       │           │
│  ┌──────────────────────────┐  │  merge, sign,     │           │
│  │ ⤒ Drop files  [ Choose ] │  │  compress         │           │
│  └──────────────────────────┘  └───────────────────┘           │
│  ( ✦ Or tell Quire: "merge these…"                    Plan )  │
│                                                               │
│  popular tools drift by                                       │
│  feature cards with demos: chat, workflows, signing, images   │
│  Every tool    one coloured sheet per family                  │
└───────────────────────────────────────────────────────────────┘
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
- All interactive elements reachable by Tab, and a visible 2 px blue focus outline.
- The drop zone is also a real `<button>` that opens a file picker.
- Thumbnails have `alt="Page 3 of 24"`. Drag-reorder has a keyboard alternative and live-region announcements.
- Contrast ≥ 4.5:1 (check `--ink-2` on `--paper`).
- Signature: typed and uploaded options exist for people who can't draw.

## 7. Performance budget
- Home page JS ≤ 120 KB gzipped (pdf.js and pdf-lib are lazy-loaded when a tool opens).
- pdf.js worker and fonts are cached by a service worker, so client tools work offline after the first visit.
