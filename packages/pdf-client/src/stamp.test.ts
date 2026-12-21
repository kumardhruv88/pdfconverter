import { type PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, degrees } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { displaySize } from './geometry'
import { pageNumbers } from './tools/page-numbers'
import { watermark } from './tools/watermark'

const noop = () => {}
type M = [number, number, number, number, number, number]
const times = (m: M, n: M): M => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
]

/** Where every text on page 1 starts and which way it runs, in the page's own space. */
async function texts(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes)
  const contents = doc.getPage(0).node.Contents() as PDFArray
  const code = [...Array(contents.size()).keys()]
    .map((i) => new TextDecoder('latin1').decode(decodePDFRawStream(contents.lookup(i) as PDFRawStream).decode()))
    .join('\n')
  const out: { x: number; y: number; dx: number; dy: number }[] = []
  const stack: M[] = []
  let ctm: M = [1, 0, 0, 1, 0, 0]
  for (const line of code.split('\n')) {
    const n = line.split(' ').slice(0, 6).map(Number) as M
    if (line === 'q') stack.push(ctm)
    else if (line === 'Q') ctm = stack.pop()!
    else if (line.endsWith(' cm')) ctm = times(n, ctm)
    else if (line.endsWith(' Tm')) {
      const [a, b, , , x, y] = times(n, ctm)
      out.push({ x, y, dx: Math.round(a * 1000) / 1000, dy: Math.round(b * 1000) / 1000 })
    }
  }
  return out
}
async function page(angle: number, crop?: [number, number, number, number]) {
  const doc = await PDFDocument.create()
  const p = doc.addPage([400, 600])
  p.setRotation(degrees(angle))
  if (crop) p.setCropBox(...crop)
  return [{ name: 'a.pdf', bytes: (await doc.save()).slice().buffer as ArrayBuffer }]
}

describe('page numbers', () => {
  it('sit at the bottom of the page as displayed, inside the crop', async () => {
    const run = async (...args: Parameters<typeof page>) => (await texts((await pageNumbers.run(await page(...args), { position: 'bottom-left' }, noop))[0]!.bytes))[0]!
    expect(await run(0)).toMatchObject({ x: 28, y: 28, dx: 1, dy: 0 })
    expect(await run(90)).toMatchObject({ x: 372, y: 28, dx: 0, dy: 1 })
    expect(await run(180)).toMatchObject({ x: 372, y: 572, dx: -1, dy: 0 })
    expect(await run(0, [100, 200, 200, 200])).toMatchObject({ x: 128, y: 228 })
  })
})

describe('watermark', () => {
  it('is centred, whatever its angle and the page rotation', async () => {
    for (const turn of [0, 90]) {
      for (const rotation of [0, 45, -90]) {
        const files = await page(turn)
        const [out] = await watermark.run(files, { text: 'CONFIDENTIAL COPY', rotation }, noop)
        const [t] = await texts(out!.bytes)
        // the middle lies ahead of the start, to its left: solve for the distance along the text
        const [vx, vy] = [200 - t!.x, 300 - t!.y]
        const along = vx * t!.dx + vy * t!.dy
        const across = -vx * t!.dy + vy * t!.dx
        expect(along).toBeGreaterThan(50)
        expect(across).toBeGreaterThan(0)
        expect(across).toBeLessThan(30)
        // and the whole length fits on the page
        const end = { x: t!.x + 2 * along * t!.dx, y: t!.y + 2 * along * t!.dy }
        for (const p of [t!, end]) {
          expect(p.x).toBeGreaterThan(0)
          expect(p.x).toBeLessThan(400)
          expect(p.y).toBeGreaterThan(0)
          expect(p.y).toBeLessThan(600)
        }
      }
    }
  })
  it('refuses an empty text, and letters it cannot draw here', async () => {
    await expect(watermark.run(await page(0), { text: ' ' }, noop)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await expect(watermark.run(await page(0), { text: 'गोपनीय' }, noop)).rejects.toMatchObject({ code: 'UNSUPPORTED_TEXT' })
  })
})

describe('displaySize', () => {
  it('ignores the part of a crop box that lies outside the paper', async () => {
    const doc = await PDFDocument.create()
    const p = doc.addPage([400, 600])
    p.setCropBox(-50, 100, 1000, 1000)
    expect(displaySize(p)).toEqual({ width: 400, height: 500 })
  })
})
