import { PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { organize } from './organize'
import { pageNumbers } from './page-numbers'
import { groupsBySize, split } from './split'
import { watermark } from './watermark'

const noop = () => {}
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

/** Pages of these widths, each with some bytes nobody can compress. */
async function file(widths: number[], weight = 0, name = 'a.pdf') {
  const doc = await PDFDocument.create()
  await doc.embedFont(StandardFonts.Helvetica)
  for (const w of widths) {
    const page = doc.addPage([w, 400])
    if (weight) {
      const noise = Uint8Array.from({ length: weight }, () => Math.random() * 256)
      const ref = doc.context.register(PDFRawStream.of(doc.context.obj({ Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, Length: weight }) as PDFDict, noise))
      page.node.setXObject(PDFName.of('Im'), ref)
      page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream('/Im Do')))
    }
  }
  return { name, bytes: (await doc.save()).slice().buffer as ArrayBuffer }
}
const widths = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((p) => p.getWidth())

describe('split by size', () => {
  it.each([[1], [2], [7], [40]])('finds the longest parts that fit (%i pages)', async (count) => {
    let tries = 0
    const groups = await groupsBySize(count, async (g) => (tries++, g.length <= 3))
    expect(groups.flat()).toEqual([...Array(count).keys()])
    expect(groups.slice(0, -1).every((g) => g.length === 3)).toBe(true)
    expect(tries).toBeLessThan(count * 2 + 4)
  })
  it('puts everything in one file when it fits, and a page that is too big in its own', async () => {
    expect(await groupsBySize(500, async () => true)).toHaveLength(1)
    expect(await groupsBySize(3, async () => false)).toEqual([[0], [1], [2]])
  })
  it('keeps real files under the limit', async () => {
    const out = await split.run([await file([200, 201, 202, 203, 204], 100_000)], { mode: 'size', maxMb: 0.25 }, noop)
    expect(out.map((o) => o.bytes.length <= 0.25 * 1_048_576)).toEqual([true, true, true])
    expect((await Promise.all(out.map((o) => widths(o.bytes)))).flat()).toEqual([200, 201, 202, 203, 204])
  })
})

describe('organize with several files', () => {
  it('mixes their pages', async () => {
    const files = [await file([100, 101]), await file([300, 301], 0, 'b.pdf')]
    const [out] = await organize.run(files, { order: [2, 1, 0, 1, 2], sources: [1, 0, 0, 1, 1] }, noop)
    expect(await widths(out!.bytes)).toEqual([301, 100, 100, 300, 301])
    await expect(organize.run(files, { order: [1], sources: [2] }, noop)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await expect(organize.run(files, { order: [3], sources: [1] }, noop)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  })
})

it('watermark takes a logo instead of text', async () => {
  for (const position of ['center', 'tiled', 'top'] as const) {
    const [out] = await watermark.run([await file([300])], { text: '', logo: { bytes: PNG, format: 'png' }, position }, noop)
    const page = (await PDFDocument.load(out!.bytes)).getPage(0)
    const pictures = page.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict)
    expect(new Set(pictures.values())).toHaveProperty('size', 1) // drawn often, stored once
  }
  await expect(watermark.run([await file([300])], { text: ' ' }, noop)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
})

it('page numbers can be larger', async () => {
  const [out] = await pageNumbers.run([await file([300])], { size: 30 }, noop)
  expect((await PDFDocument.load(out!.bytes)).getPageCount()).toBe(1)
})
