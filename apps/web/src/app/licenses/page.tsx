import type { Metadata } from 'next'
import { site } from '@/lib/site'

export const metadata: Metadata = { title: 'Licenses' }

const ENGINES = [
  ['pdf-lib', 'MIT', 'In-browser merge, rotate, page numbers, watermark'],
  ['@cantoo/pdf-lib', 'MIT', 'Unlocking password-protected PDFs in the browser'],
  ['PDF.js', 'Apache-2.0', 'Rendering and text extraction'],
  ['OpenJPEG, PDFium JBIG2, qcms, QuickJS (part of PDF.js)', 'BSD-2-Clause / BSD-3-Clause / MIT', 'Pictures and colours inside PDFs'],
  ['Adobe CMap resources, Foxit and Liberation fonts (part of PDF.js)', 'BSD-3-Clause / GPL-2.0 with font exception', 'Asian text, and fonts a PDF leaves out'],
  ['qpdf / pikepdf', 'Apache-2.0 / MPL-2.0', 'Repair, encryption, structure'],
  ['Ghostscript', 'AGPL-3.0', 'Compression, PDF/A'],
  ['PyMuPDF', 'AGPL-3.0', 'True redaction, text positions'],
  ['pdf2docx', 'GPL-3.0', 'PDF to Word'],
  ['LibreOffice', 'MPL-2.0', 'Office ↔ PDF'],
  ['OCRmyPDF + Tesseract', 'MPL-2.0 / Apache-2.0', 'OCR'],
  ['pdfplumber, openpyxl, python-pptx', 'MIT', 'PDF to Excel, Markdown and PowerPoint'],
  ['MediaPipe Tasks Vision, with the BlazeFace and Magic Touch models', 'Apache-2.0', 'Finding faces and objects in pictures'],
  ['libheif', 'LGPL-3.0', 'iPhone photos (HEIC)'],
  ['utif2, ag-psd', 'MIT', 'TIFF and Photoshop files'],
  ['gifenc', 'MIT', 'GIF files and small PNGs'],
  ['node-forge', 'BSD-3-Clause', 'Digital signatures'],
  ['qrcode-generator', 'MIT', 'QR code for scanning with a phone'],
  ['WeasyPrint', 'BSD-3-Clause', 'HTML to PDF'],
  ['PDFium (pypdfium2)', 'BSD-3-Clause / Apache-2.0', 'Slide backgrounds'],
  ['Ollama', 'MIT', 'Local AI runtime'],
]

export default function LicensesPage() {
  return (
    <div lang="en" className="max-w-3xl space-y-6 pt-16">
      <h1 className="font-display text-5xl leading-none sm:text-6xl">Licenses</h1>
      <p className="text-lg text-ink-2">
        Quire’s own code is MIT. Some engines are AGPL. As that license requires, the complete source of this service is
        available at <a className="text-accent" href={site.sourceUrl}>{site.sourceUrl}</a>.
      </p>
      <table className="w-full text-left text-sm">
        <thead className="text-ink-2">
          <tr><th className="py-2">Engine</th><th>License</th><th>Used for</th></tr>
        </thead>
        <tbody>
          {ENGINES.map(([name, lic, use]) => (
            <tr key={name} className="border-t border-rule">
              <td className="py-2 font-medium">{name}</td>
              <td className="tabular-nums text-xs">{lic}</td>
              <td className="text-ink-2">{use}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
