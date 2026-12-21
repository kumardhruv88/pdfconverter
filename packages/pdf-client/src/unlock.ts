import type { PDFDocument } from '@cantoo/pdf-lib'
import { loadPdf } from './load'
import { ToolError } from './types'

// pdf-lib can't decrypt. Its fork @cantoo/pdf-lib (MIT) can, so it is loaded on demand and used only
// here: every other tool keeps using pdf-lib on the plain copy this file produces.
const fork = () => import('@cantoo/pdf-lib')

/** True when the PDF is encrypted, including "opens freely but editing is restricted". */
export async function isLocked(bytes: ArrayBuffer): Promise<boolean> {
  try {
    await loadPdf(bytes)
    return false
  } catch (e) {
    return (e as ToolError).code === 'PDF_ENCRYPTED'
  }
}

/**
 * The fork writes the old cross-reference and object streams back as ordinary objects. They still
 * mention /Encrypt and hold outdated copies of objects, so a later load could trust them.
 */
function dropLeftovers(doc: PDFDocument, { PDFInvalidObject, PDFName, PDFRawStream }: typeof import('@cantoo/pdf-lib')): void {
  const containers = [PDFName.of('XRef'), PDFName.of('ObjStm')]
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      if (containers.some((type) => obj.dict.get(PDFName.of('Type')) === type)) doc.context.delete(ref)
    } else if (obj instanceof PDFInvalidObject) {
      // a cross-reference stream is never encrypted, so "decrypting" it leaves an unparsed object
      const raw = new Uint8Array(obj.sizeInBytes())
      obj.copyBytesInto(raw, 0)
      if (/\/Type\s*\/XRef/.test(new TextDecoder('latin1').decode(raw))) doc.context.delete(ref)
    }
  }
}

/** Decrypted copy of a PDF, made on this device. Needs the correct password: nothing is guessed. */
export async function unlockPdf(bytes: ArrayBuffer, password: string): Promise<Uint8Array> {
  const lib = await fork()
  let doc: PDFDocument
  try {
    doc = await lib.PDFDocument.load(bytes, { password, updateMetadata: false })
  } catch (e) {
    const msg = String((e as Error).message ?? e)
    throw new ToolError(/password/i.test(msg) ? 'WRONG_PASSWORD' : 'UNLOCK_FAILED', msg)
  }
  if (!doc.context.trailerInfo.Info) {
    // With cross-reference streams the fork loses the trailer (title, author, which catalog is
    // current). References aren't encrypted, so read them from the locked file.
    const { trailerInfo } = (await lib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })).context
    doc.context.trailerInfo.Info = trailerInfo.Info
    doc.context.trailerInfo.Root = trailerInfo.Root ?? doc.context.trailerInfo.Root
  }
  dropLeftovers(doc, lib)
  const out = await doc.save({ useObjectStreams: true })
  if (await isLocked(out.buffer as ArrayBuffer)) throw new ToolError('UNLOCK_FAILED', 'copy is still encrypted')
  return out
}
