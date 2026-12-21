"""Structure-aware chunking.

Input is a flat list of layout elements (what Docling yields: headings, paragraphs,
tables, list items, each with a page number). Output chunks respect section boundaries,
keep tables whole, carry their heading path for context, and know their page span for
citations.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Element:
    kind: str  # "heading" | "paragraph" | "table" | "list"
    text: str
    page: int
    level: int = 1  # heading level


@dataclass
class Chunk:
    content: str
    page_start: int
    page_end: int
    heading_path: list[str] = field(default_factory=list)

    @property
    def contextualized(self) -> str:
        """What gets embedded: heading breadcrumbs + body (improves retrieval on long docs)."""
        crumbs = " › ".join(self.heading_path)
        return f"{crumbs}\n\n{self.content}" if crumbs else self.content


def approx_tokens(text: str) -> int:
    return int(len(text.split()) * 1.3) + 1


def chunk_elements(elements: list[Element], max_tokens: int = 450, overlap_tokens: int = 60) -> list[Chunk]:
    chunks: list[Chunk] = []
    path: list[tuple[int, str]] = []  # (level, title)
    buf: list[Element] = []

    def heading_path() -> list[str]:
        return [t for _, t in path]

    def flush() -> None:
        if not buf:
            return
        chunks.append(Chunk("\n\n".join(e.text for e in buf), buf[0].page, buf[-1].page, heading_path()))
        # carry a tail of the previous chunk forward as overlap (paragraph granularity)
        tail: list[Element] = []
        for e in reversed(buf):
            if e.kind == "table" or sum(approx_tokens(x.text) for x in tail) + approx_tokens(e.text) > overlap_tokens:
                break
            tail.insert(0, e)
        buf[:] = tail

    for el in elements:
        if el.kind == "heading":
            flush()
            buf.clear()  # no overlap across sections
            path[:] = [(lv, t) for lv, t in path if lv < el.level] + [(el.level, el.text.strip())]
            continue
        if el.kind == "table":
            flush()
            buf.clear()
            chunks.append(Chunk(el.text, el.page, el.page, heading_path()))
            continue
        if buf and sum(approx_tokens(e.text) for e in buf) + approx_tokens(el.text) > max_tokens:
            flush()
        if approx_tokens(el.text) > max_tokens:
            # a single huge paragraph: split by sentences-ish word windows
            words = el.text.split()
            step = int(max_tokens / 1.3)
            for i in range(0, len(words), step):
                chunks.append(Chunk(" ".join(words[i : i + step]), el.page, el.page, heading_path()))
            buf.clear()
            continue
        buf.append(el)
    flush()
    return [c for c in chunks if c.content.strip()]


def chunk_pages(pages: list[str]) -> list[Chunk]:
    """Chunks of plain page text that never span two pages, so every citation names one page."""
    return [
        chunk
        for number, text in enumerate(pages, start=1)
        for chunk in chunk_elements([Element("paragraph", p, number) for p in text.split("\n\n") if p.strip()])
    ]
