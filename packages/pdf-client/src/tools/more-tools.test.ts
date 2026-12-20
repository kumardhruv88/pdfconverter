import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { jpegOrientation } from '../exif'
import { jpgToPdf } from './jpg-to-pdf'
import { organize } from './organize'
import { split, splitGroups } from './split'

const noop = () => {}

async function numbered(pages: number) {
  const d = await PDFDocument.create()
  for (let i = 0; i < pages; i++) d.addPage([100 + i, 200]) // width encodes the source page
  const b = await d.save()
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
const widths = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getPages().map((p) => p.getWidth())

// 1x1 red PNG
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

describe('split', () => {
  it('groups by ranges, every N and extract', () => {
    expect(splitGroups(5, { mode: 'ranges', ranges: '1-2, 4-' })).toEqual([[0, 1], [3, 4]])
    expect(splitGroups(5, { mode: 'every', every: 2 })).toEqual([[0, 1], [2, 3], [4]])
    expect(splitGroups(5, { mode: 'extract', ranges: '2,4' })).toEqual([[1, 3]])
    expect(splitGroups(3, { mode: 'ranges', ranges: 'all' })).toEqual([[0], [1], [2]])
  })
  it('produces one named file per group', async () => {
    const out = await split.run([{ name: 'doc.pdf', bytes: await numbered(4) }], { mode: 'ranges', ranges: '1-2,3-4' }, noop)
    expect(out.map((o) => o.name)).toEqual(['doc_p1-2.pdf', 'doc_p3-4.pdf'])
    expect(await widths(out[1]!.bytes)).toEqual([102, 103])
  })
})

describe('organize', () => {
  it('reorders, duplicates, deletes, inserts blanks and rotates', async () => {
    const [out] = await organize.run([{ name: 'd.pdf', bytes: await numbered(3) }], { order: [3, 1, 1, 0], rotations: [90, 0, 0, 0] }, noop)
    const doc = await PDFDocument.load(out!.bytes)
    expect(doc.getPages().map((p) => p.getWidth())).toEqual([102, 100, 100, 100])
    expect(doc.getPage(0).getRotation().angle).toBe(90)
  })
  it('rejects out-of-range pages', async () => {
    await expect(organize.run([{ name: 'd.pdf', bytes: await numbered(2) }], { order: [5] }, noop)).rejects.toThrow()
  })
})

describe('jpg-to-pdf', () => {
  it('fits the page to the image, or uses A4', async () => {
    const bytes = PNG.buffer.slice(0) as ArrayBuffer
    const [fit] = await jpgToPdf.run([{ name: 'a.png', bytes }], {}, noop)
    expect((await PDFDocument.load(fit!.bytes)).getPage(0).getSize()).toEqual({ width: 1, height: 1 })
    const [a4] = await jpgToPdf.run([{ name: 'a.png', bytes }, { name: 'b.png', bytes }], { pageSize: 'a4' }, noop)
    const doc = await PDFDocument.load(a4!.bytes)
    expect(doc.getPageCount()).toBe(2)
    expect(Math.round(doc.getPage(0).getWidth())).toBe(595)
  })
  it('one PDF per image when merge is off', async () => {
    const bytes = PNG.buffer.slice(0) as ArrayBuffer
    const out = await jpgToPdf.run([{ name: 'a.png', bytes }, { name: 'b.png', bytes }], { merge: false }, noop)
    expect(out.map((o) => o.name)).toEqual(['a.pdf', 'b.pdf'])
  })
})

describe('exif', () => {
  it('reads orientation from an APP1 segment', () => {
    const tiff = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]
    const app1 = [0xff, 0xe1, 0, 2 + 6 + tiff.length, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]
    expect(jpegOrientation(Uint8Array.from([0xff, 0xd8, ...app1, 0xff, 0xd9]))).toBe(6)
    expect(jpegOrientation(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]))).toBe(1)
  })
})
