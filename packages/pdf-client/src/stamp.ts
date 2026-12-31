import {
  concatTransformationMatrix, degrees, popGraphicsState, pushGraphicsState, rgb, type PDFDocument, type PDFFont, type PDFPage,
} from 'pdf-lib'
import { displayMatrix } from './geometry'
import { ToolError } from './types'

export type Stamp = {
  /** Width of the text at size 1. */
  unit: number
  /** x, y: start of the baseline on the page as displayed, from its bottom-left corner. */
  draw(page: PDFPage, x: number, y: number, size: number, look?: { angle?: number; opacity?: number }): void
}
type Rgb = [number, number, number]

function inDisplay(page: PDFPage, paint: () => void) {
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...displayMatrix(page)))
  paint()
  page.pushOperators(popGraphicsState())
}

/** A picture to put on many pages. `size` is its height. */
export async function pictureStamp(doc: PDFDocument, bytes: Uint8Array, format: 'png' | 'jpg'): Promise<Stamp> {
  const image = await (format === 'png' ? doc.embedPng(bytes) : doc.embedJpg(bytes))
  const unit = image.width / image.height
  return {
    unit,
    draw: (page, x, y, size, { angle = 0, opacity = 1 } = {}) =>
      inDisplay(page, () => page.drawImage(image, { x, y, width: unit * size, height: size, opacity, rotate: degrees(angle) })),
  }
}

/** Text to put on many pages. Letters the standard fonts lack are drawn by the browser and placed as a picture. */
export async function makeStamp(doc: PDFDocument, font: PDFFont, text: string, color: Rgb, bold = false): Promise<Stamp> {
  try {
    font.encodeText(text)
    return {
      unit: font.widthOfTextAtSize(text, 1),
      draw: (page, x, y, size, { angle = 0, opacity = 1 } = {}) =>
        inDisplay(page, () => page.drawText(text, { x, y, size, font, color: rgb(...color), opacity, rotate: degrees(angle) })),
    }
  } catch {
    // not Latin: below
  }
  if (typeof OffscreenCanvas === 'undefined') throw new ToolError('UNSUPPORTED_TEXT')
  const css = (px: number) => `${bold ? 'bold ' : ''}${px}px Helvetica, Arial, sans-serif`
  const measure = new OffscreenCanvas(1, 1).getContext('2d')!
  measure.font = css(100)
  const unit = Math.max(0.01, measure.measureText(text).width / 100)
  const px = Math.min(160, 4000 / unit)
  const canvas = new OffscreenCanvas(Math.ceil(unit * px), Math.ceil(px * 1.5))
  const ctx = canvas.getContext('2d')!
  ctx.font = css(px)
  ctx.fillStyle = `rgb(${color.map((c) => Math.round(c * 255)).join(' ')})`
  ctx.fillText(text, 0, px * 1.1) // baseline: 0.4 em above the lower edge
  const image = await doc.embedPng(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
  return {
    unit,
    draw: (page, x, y, size, { angle = 0, opacity = 1 } = {}) => {
      const a = (angle * Math.PI) / 180
      const drop = size * 0.4
      inDisplay(page, () =>
        page.drawImage(image, {
          x: x + drop * Math.sin(a), y: y - drop * Math.cos(a), width: unit * size, height: size * 1.5, opacity, rotate: degrees(angle),
        }),
      )
    },
  }
}
