import type { Item } from '@quire/pdf-client/overlay'

/** Characters the standard PDF fonts can write (WinAnsi). */
const LATIN = /^[\n\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/
export const isLatin = (text: string) => LATIN.test(text)

const CSS_FONT = { sans: 'Helvetica, Arial, sans-serif', serif: '"Times New Roman", Times, serif', mono: '"Courier New", Courier, monospace' }
export const cssFont = (font: keyof typeof CSS_FONT = 'sans') => CSS_FONT[font]

export async function canvasBytes(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.92))
  if (!blob) throw new Error('could not encode image')
  return new Uint8Array(await blob.arrayBuffer())
}

/** Hindi, Arabic, emoji…: let the browser's fonts draw it, and place it as a sharp picture. */
async function textToImage(it: Item & { type: 'text' }, pageW: number, pageH: number): Promise<Item> {
  const scale = 4
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const font = `${it.bold ? 'bold ' : ''}${it.size * scale}px ${cssFont(it.font)}`
  const lines = it.text.split('\n')
  ctx.font = font
  const w = Math.max(1, ...lines.map((l) => ctx.measureText(l).width))
  const lineHeight = it.size * 1.25 * scale
  canvas.width = Math.ceil(w)
  canvas.height = Math.ceil(lineHeight * lines.length + it.size * 0.3 * scale)
  ctx.font = font // resizing a canvas resets its state
  ctx.fillStyle = it.color
  lines.forEach((l, i) => ctx.fillText(l, 0, it.size * scale * 0.95 + i * lineHeight))
  const box = { page: it.page, x: it.x, y: it.y, w: canvas.width / scale / pageW, h: canvas.height / scale / pageH }
  return { ...box, type: 'image', format: 'png', bytes: await canvasBytes(canvas) }
}

export type PlacedItem = Item & { id: number; pageW: number; pageH: number; url?: string; place?: number }

/** Editor objects -> what the pdf worker accepts. */
export function prepareItems(items: PlacedItem[]): Promise<Item[]> {
  return Promise.all(
    items
      .filter((it) => it.type !== 'text' || it.text.trim())
      .map(async ({ id: _id, url: _url, place: _place, pageW, pageH, ...rest }) => {
        const it = rest as Item
        return it.type === 'text' && !isLatin(it.text) ? textToImage(it, pageW, pageH) : it
      }),
  )
}

/** Any picture the browser can read, upright (EXIF) and at a sensible size. */
export async function readImage(file: Blob): Promise<{ bytes: Uint8Array; format: 'png' | 'jpg'; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const k = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * k))
  canvas.height = Math.max(1, Math.round(bitmap.height * k))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const jpg = file.type === 'image/jpeg'
  const bytes = await canvasBytes(canvas, jpg ? 'image/jpeg' : 'image/png')
  return { bytes, format: jpg ? 'jpg' : 'png', width: canvas.width, height: canvas.height }
}
