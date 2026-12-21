"""Standalone script: `python -I pdf2docx_cli.py in.pdf out.docx`.

pdf2docx is GPL-3.0 and needs PyMuPDF (AGPL-3.0), so it only ever runs in its own process.
Nothing in the app imports this file (ADR-0002).
"""

import sys


def main() -> int:
    from pdf2docx import Converter

    converter = Converter(sys.argv[1])
    try:
        # by default a page that fails is skipped silently; fail instead, so the next engine can try
        converter.convert(sys.argv[2], ignore_page_error=False)
    finally:
        converter.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
