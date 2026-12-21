"""Engine adapters. Each tool maps to an ordered list of engines; the first licensed and
installed one runs, the rest are fallbacks (ADR-0002)."""

from app.engines.base import Engine, EngineError, JobContext, pick, run_engine
from app.engines.convert import PdfA, PdfConverter
from app.engines.ghostscript import GhostscriptCompress
from app.engines.html import WeasyPrintHtml
from app.engines.libreoffice import LibreOfficeConvert
from app.engines.ocr import OcrMyPdf
from app.engines.pdf_to_word import LibreOfficePdfToDocx, Pdf2Docx
from app.engines.pikepdf_engines import (
    PikepdfCompress,
    PikepdfExtractImages,
    PikepdfProtect,
    PikepdfRepair,
    PikepdfUnlock,
)
from app.engines.redact import PyMuPdfRedact
from app.engines.translate import LlmTranslate

_office = LibreOfficeConvert()

TOOL_ENGINES: dict[str, list[Engine]] = {
    "compress": [GhostscriptCompress(), PikepdfCompress()],
    "repair": [PikepdfRepair()],
    "protect": [PikepdfProtect()],
    "unlock": [PikepdfUnlock()],
    "word-to-pdf": [_office],
    "powerpoint-to-pdf": [_office],
    "excel-to-pdf": [_office],
    "ocr": [OcrMyPdf()],
    "pdf-to-word": [Pdf2Docx(), LibreOfficePdfToDocx()],
    "pdf-to-excel": [PdfConverter("excel", "xlsx")],
    "pdf-to-powerpoint": [PdfConverter("powerpoint", "pptx")],
    "pdf-to-markdown": [PdfConverter("markdown", "md")],
    "pdf-to-pdfa": [PdfA()],
    "html-to-pdf": [WeasyPrintHtml()],
    "redact": [PyMuPdfRedact()],
    "translate": [LlmTranslate()],
    "pdf-to-jpg": [PikepdfExtractImages()],  # extract mode only; page rendering is client-side
}

__all__ = ["TOOL_ENGINES", "Engine", "EngineError", "GhostscriptCompress", "JobContext", "pick", "run_engine"]
