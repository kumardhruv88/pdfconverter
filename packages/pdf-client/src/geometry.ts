import type { PDFPage } from 'pdf-lib'

/** Top-left based, as the user sees the page (after /Rotate and CropBox). */
export type Box = { x: number; y: number; w: number; h: number }

export const pageAngle = (page: PDFPage) => (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270

/** Page size in points as displayed: rotated pages swap width and height. */
export function displaySize(page: PDFPage): { width: number; height: number } {
  const { width, height } = page.getCropBox()
  return pageAngle(page) % 180 ? { width: height, height: width } : { width, height }
}

/**
 * Matrix [a b c d e f] from "displayed page, origin bottom-left, y up" to PDF user space. Drawing inside
 * it puts things upright where the user sees them, whatever the page's rotation or crop.
 */
export function displayMatrix(page: PDFPage): [number, number, number, number, number, number] {
  const { x, y, width, height } = page.getCropBox()
  switch (pageAngle(page)) {
    case 90:
      return [0, 1, -1, 0, x + width, y]
    case 180:
      return [-1, 0, 0, -1, x + width, y + height]
    case 270:
      return [0, -1, 1, 0, x, y + height]
    default:
      return [1, 0, 0, 1, x, y]
  }
}

/** Displayed box in points -> rectangle in PDF user space. */
export function toPageRect(page: PDFPage, b: Box): { x: number; y: number; width: number; height: number } {
  const [a, bb, c, d, e, f] = displayMatrix(page)
  const H = displaySize(page).height
  const at = (px: number, py: number) => [a * px + c * py + e, bb * px + d * py + f] as const
  const [x1, y1] = at(b.x, H - b.y)
  const [x2, y2] = at(b.x + b.w, H - b.y - b.h)
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x1 - x2), height: Math.abs(y1 - y2) }
}
