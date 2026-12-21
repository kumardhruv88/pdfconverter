import { PDFDocument } from 'pdf-lib'
import { ToolError } from './types'

export async function loadPdf(bytes: ArrayBuffer): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false })
  } catch (e) {
    const msg = String((e as Error).message ?? e)
    if (/encrypt/i.test(msg)) throw new ToolError('PDF_ENCRYPTED')
    throw new ToolError('PDF_CORRUPT', msg)
  }
}

export async function savePdf(doc: PDFDocument, redrawFields = true): Promise<Uint8Array> {
  doc.setProducer('Quire')
  return doc.save({ useObjectStreams: true, updateFieldAppearances: redrawFields })
}

export const stem = (name: string) => name.replace(/\.[^.]+$/, '')
