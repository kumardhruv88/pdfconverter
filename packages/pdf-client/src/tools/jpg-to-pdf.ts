import { PDFDocument, degrees, type PDFImage } from 'pdf-lib'
import { jpegOrientation } from '../exif'
import { savePdf, stem } from '../load'
import { ToolError, type ClientTool, type Output } from '../types'

type Opts = {
  pageSize?: 'fit' | 'a4' | 'letter'
  orientation?: 'auto' | 'portrait' | 'landscape'
  margin?: 'none' | 'small' | 'big'
  merge?: boolean
}

const SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const
const MARGINS = { none: 0, small: 20, big: 50 } as const

const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8
const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47

/** WebP/GIF/BMP → PNG via OffscreenCanvas (browser worker only). */
async function toPng(bytes: Uint8Array, mime: string): Promise<Uint8Array> {
  if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw new ToolError('UNSUPPORTED_TYPE', 'This image type needs a modern browser')
  }
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }))
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return new Uint8Array(await blob.arrayBuffer())
}

async function embed(doc: PDFDocument, bytes: Uint8Array, name: string): Promise<{ image: PDFImage; rotate: number }> {
  if (isJpeg(bytes)) {
    // JPEGs are embedded as-is (no recompression); EXIF orientation becomes page drawing rotation
    const o = jpegOrientation(bytes)
    return { image: await doc.embedJpg(bytes), rotate: o === 3 ? 180 : o === 6 ? 90 : o === 8 ? 270 : 0 }
  }
  if (isPng(bytes)) return { image: await doc.embedPng(bytes), rotate: 0 }
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'heic' || ext === 'heif') throw new ToolError('UNSUPPORTED_TYPE', 'HEIC is not supported yet. Export as JPG first.')
  return { image: await doc.embedPng(await toPng(bytes, `image/${ext || 'png'}`)), rotate: 0 }
}

function addImagePage(doc: PDFDocument, image: PDFImage, rotate: number, o: Required<Opts>) {
  const quarter = rotate === 90 || rotate === 270
  const w = quarter ? image.height : image.width // displayed size after EXIF rotation
  const h = quarter ? image.width : image.height
  const margin = MARGINS[o.margin]
  let pw: number, ph: number
  if (o.pageSize === 'fit') {
    pw = w + margin * 2
    ph = h + margin * 2
  } else {
    const [a, b] = SIZES[o.pageSize]
    const landscape = o.orientation === 'landscape' || (o.orientation === 'auto' && w > h)
    ;[pw, ph] = landscape ? [b, a] : [a, b]
  }
  const scale = Math.min((pw - margin * 2) / w, (ph - margin * 2) / h, o.pageSize === 'fit' ? 1 : Infinity)
  const dw = w * scale
  const dh = h * scale
  const x = (pw - dw) / 2
  const y = (ph - dh) / 2
  const page = doc.addPage([pw, ph])
  // `rotate` is clockwise (EXIF); pdf-lib rotates counter-clockwise around the anchor point,
  // so draw with -rotate and move the anchor so the rotated image fills the target box.
  const iw = quarter ? dh : dw
  const ih = quarter ? dw : dh
  const anchor = {
    0: { x, y },
    90: { x, y: y + dh },
    180: { x: x + dw, y: y + dh },
    270: { x: x + dw, y },
  }[rotate as 0 | 90 | 180 | 270]
  page.drawImage(image, { ...anchor, width: iw, height: ih, rotate: degrees(-rotate) })
}

export const jpgToPdf: ClientTool<Opts> = {
  id: 'jpg-to-pdf',
  async run(files, opts, progress) {
    const o: Required<Opts> = { pageSize: 'fit', orientation: 'auto', margin: 'none', merge: true, ...opts }
    const outputs: Output[] = []
    let doc = await PDFDocument.create()
    for (const [i, f] of files.entries()) {
      if (!o.merge) doc = await PDFDocument.create()
      const { image, rotate } = await embed(doc, new Uint8Array(f.bytes), f.name)
      addImagePage(doc, image, rotate, o)
      if (!o.merge) outputs.push({ name: `${stem(f.name)}.pdf`, bytes: await savePdf(doc), mime: 'application/pdf' })
      progress((i + 1) / files.length, `Added ${f.name}`)
    }
    if (o.merge) outputs.push({ name: files.length === 1 ? `${stem(files[0]!.name)}.pdf` : 'images.pdf', bytes: await savePdf(doc), mime: 'application/pdf' })
    return outputs
  },
}
