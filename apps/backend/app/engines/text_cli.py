"""Standalone script: `python -I text_cli.py in.pdf out.json`. Writes the text of each page (PDFium)."""

from __future__ import annotations

import json
import sys


def main(src: str, dst: str) -> None:
    import pypdfium2 as pdfium

    pages = []
    with pdfium.PdfDocument(src) as doc:
        for page in doc:
            text = page.get_textpage()
            pages.append(text.get_text_range().replace("\r\n", "\n").replace("\ufffe", ""))
            text.close()
            page.close()
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(pages, f)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
