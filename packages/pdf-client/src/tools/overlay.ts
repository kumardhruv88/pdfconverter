import {
  BlendMode, concatTransformationMatrix, LineCapStyle, popGraphicsState, pushGraphicsState, rgb, StandardFonts,
  PDFDict, PDFHexString, PDFName, PDFString, type PDFDocument, type PDFFont, type PDFImage, type PDFPage,
} from 'pdf-lib'
import { isSealed, signWithCertificate, type Certificate } from '../certificate'
import { displayMatrix, displaySize, type Box } from '../geometry'
import { loadPdf, savePdf, stem } from '../load'
import { isComplete, parseRequest, REQUEST_KEY, waitingFor, type SignAnswer, type SignRequest } from '../sign-request'
import { ToolError, type ClientTool } from '../types'

export type FontName = 'sans' | 'serif' | 'mono'

/**
 * One object placed on a page. Page numbers start at 1; x, y, w, h and pen points are fractions of the
 * displayed page from its top-left corner; sizes and widths are in points.
 */
export type Item = { page: number } & Box &
  (
    | { type: 'text'; text: string; size: number; color: string; font?: FontName; bold?: boolean }
    | { type: 'image'; bytes: Uint8Array; format: 'png' | 'jpg' }
    | { type: 'rect' | 'ellipse'; color: string; stroke: number; fill?: boolean }
    | { type: 'highlight' | 'whiteout'; color?: string }
    | { type: 'line' | 'arrow'; color: string; stroke: number; flip?: boolean; reverse?: boolean } // reverse: starts at the right
    | { type: 'pen'; color: string; stroke: number; points: [number, number][] }
  )

export const LINE_HEIGHT = 1.25
const FONTS: Record<FontName, [StandardFonts, StandardFonts]> = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold],
}

function hex(color: string) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color)
  if (!m) throw new ToolError('VALIDATION_ERROR', 'bad colour')
  return rgb(parseInt(m[1]!, 16) / 255, parseInt(m[2]!, 16) / 255, parseInt(m[3]!, 16) / 255)
}

class Painter {
  private fonts = new Map<string, PDFFont>()
  private images = new Map<Uint8Array, PDFImage>()
  constructor(private doc: PDFDocument) {}

  private async font(name: FontName = 'sans', bold = false) {
    const id = FONTS[name][bold ? 1 : 0]
    let font = this.fonts.get(id)
    if (!font) this.fonts.set(id, (font = await this.doc.embedFont(id)))
    return font
  }

  private async image(bytes: Uint8Array, format: 'png' | 'jpg') {
    let image = this.images.get(bytes)
    if (!image) this.images.set(bytes, (image = await (format === 'png' ? this.doc.embedPng(bytes) : this.doc.embedJpg(bytes))))
    return image
  }

  /** Coordinates here: displayed page, origin bottom-left (see displayMatrix). */
  async draw(page: PDFPage, it: Item, W: number, H: number) {
    const x = it.x * W
    const w = it.w * W
    const h = it.h * H
    const top = H - it.y * H
    const y = top - h
    switch (it.type) {
      case 'text': {
        const font = await this.font(it.font, it.bold)
        const lines = it.text.split('\n')
        try {
          lines.forEach((line) => font.encodeText(line))
        } catch {
          throw new ToolError('UNSUPPORTED_TEXT', 'the standard PDF fonts only have Latin letters')
        }
        lines.forEach((line, i) =>
          page.drawText(line, { x, y: top - it.size * (0.95 + i * LINE_HEIGHT), size: it.size, font, color: hex(it.color) }),
        )
        break
      }
      case 'image':
        page.drawImage(await this.image(it.bytes, it.format), { x, y, width: w, height: h })
        break
      case 'rect':
        page.drawRectangle({ x, y, width: w, height: h, ...this.shape(it) })
        break
      case 'ellipse':
        page.drawEllipse({ x: x + w / 2, y: y + h / 2, xScale: w / 2, yScale: h / 2, ...this.shape(it) })
        break
      case 'highlight':
        page.drawRectangle({ x, y, width: w, height: h, color: hex(it.color ?? '#ffe45c'), blendMode: BlendMode.Multiply })
        break
      case 'whiteout':
        page.drawRectangle({ x, y, width: w, height: h, color: hex(it.color ?? '#ffffff') })
        break
      case 'line':
      case 'arrow': {
        let a = { x, y: it.flip ? y : top }
        let b = { x: x + w, y: it.flip ? top : y }
        if (it.reverse) [a, b] = [b, a]
        const line = (start: typeof a, end: typeof a) =>
          page.drawLine({ start, end, thickness: it.stroke, color: hex(it.color), lineCap: LineCapStyle.Round })
        line(a, b)
        if (it.type === 'arrow') {
          const angle = Math.atan2(b.y - a.y, b.x - a.x)
          const len = Math.max(8, it.stroke * 4)
          for (const d of [-1, 1]) {
            const t = angle + Math.PI + (d * Math.PI) / 7
            line(b, { x: b.x + len * Math.cos(t), y: b.y + len * Math.sin(t) })
          }
        }
        break
      }
      case 'pen': {
        const points = it.points.map(([px, py]) => ({ x: px * W, y: H - py * H }))
        points.slice(1).forEach((end, i) =>
          page.drawLine({ start: points[i]!, end, thickness: it.stroke, color: hex(it.color), lineCap: LineCapStyle.Round }),
        )
        break
      }
    }
  }

  private shape(it: { color: string; stroke: number; fill?: boolean }) {
    return it.fill ? { color: hex(it.color) } : { borderColor: hex(it.color), borderWidth: it.stroke }
  }
}

function readRequest(doc: PDFDocument): SignRequest | null {
  const info = doc.context.lookup(doc.context.trailerInfo.Info)
  const value = info instanceof PDFDict ? info.lookup(PDFName.of(REQUEST_KEY)) : undefined
  return value instanceof PDFHexString || value instanceof PDFString ? parseRequest(value.decodeText()) : null
}

function writeRequest(doc: PDFDocument, request: SignRequest | null) {
  const { context } = doc
  let info = context.lookup(context.trailerInfo.Info)
  if (!(info instanceof PDFDict)) context.trailerInfo.Info = context.register((info = PDFDict.withContext(context)))
  const key = PDFName.of(REQUEST_KEY)
  if (request) (info as PDFDict).set(key, PDFHexString.fromText(JSON.stringify(request)))
  else (info as PDFDict).delete(key)
}

/** Stores who signs where. The file then goes from person to person. */
async function prepareRequest(bytes: ArrayBuffer, wanted: SignRequest): Promise<Uint8Array> {
  const request = parseRequest(JSON.stringify(wanted))
  if (!request || !isComplete(request)) throw new ToolError('REQUEST_INCOMPLETE')
  const doc = await loadPdf(bytes)
  if (isSealed(doc)) throw new ToolError('ALREADY_SIGNED')
  const last = doc.getPageCount()
  if (request.places.some((p) => p.page > last)) throw new ToolError('VALIDATION_ERROR', 'a place on a page that does not exist')
  writeRequest(doc, request)
  return savePdf(doc)
}

/** Ticks one person off. After the last one the request goes, so that no names stay hidden in the file. */
function answerRequest(doc: PDFDocument, { signer, filled }: SignAnswer, sealing: boolean) {
  const request = readRequest(doc)
  const person = request?.signers[signer]
  if (!request || !person || person.signed) throw new ToolError('VALIDATION_ERROR', 'nobody is waiting under this name')
  if (isSealed(doc)) throw new ToolError('ALREADY_SIGNED')
  if (request.places.some((p, i) => p.signer === signer && !filled.includes(i))) throw new ToolError('PLACES_LEFT')
  person.signed = true
  const left = waitingFor(request).length > 0
  if (left && sealing) throw new ToolError('SIGNERS_LEFT')
  writeRequest(doc, left ? request : null)
}

type OverlayOptions = { items?: Item[]; certificate?: Certificate; request?: SignRequest; answer?: SignAnswer }

function overlayTool(id: 'edit' | 'sign', suffix: string): ClientTool<OverlayOptions> {
  return {
    id,
    async run(files, { items = [], certificate, request, answer }, progress) {
      if (request) {
        const f = files[0]!
        return [{ name: `${stem(f.name)}_to-sign.pdf`, bytes: await prepareRequest(f.bytes, request), mime: 'application/pdf' }]
      }
      if (!items.length && !certificate) throw new ToolError('NOTHING_PLACED')
      const f = files[0]!
      const name = `${stem(f.name)}_${suffix}.pdf`
      if (!items.length) return [{ name, bytes: await signWithCertificate(f.bytes, certificate!), mime: 'application/pdf' }]
      const doc = await loadPdf(f.bytes)
      if (answer) answerRequest(doc, answer, Boolean(certificate))
      const pages = doc.getPages()
      const painter = new Painter(doc)
      for (const [i, it] of items.entries()) {
        const page = pages[it.page - 1]
        if (!page) throw new ToolError('VALIDATION_ERROR', `no page ${it.page}`)
        const { width, height } = displaySize(page)
        page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...displayMatrix(page)))
        await painter.draw(page, it, width, height)
        page.pushOperators(popGraphicsState())
        progress((i + 1) / items.length, 'Placing')
      }
      let bytes = await savePdf(doc)
      if (certificate) {
        progress(1, 'Signing')
        bytes = await signWithCertificate(bytes.slice().buffer as ArrayBuffer, certificate)
      }
      return [{ name, bytes, mime: 'application/pdf' }]
    },
  }
}

export const edit = overlayTool('edit', 'edited')
export const sign = overlayTool('sign', 'signed')
