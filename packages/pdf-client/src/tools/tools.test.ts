import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { merge } from './merge'
import { pageNumbers, formatNumber } from './page-numbers'
import { rotate } from './rotate'

const noop = () => {}

async function blank(pages: number) {
  const d = await PDFDocument.create()
  for (let i = 0; i < pages; i++) d.addPage([595, 842])
  const bytes = await d.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

describe('client tools', () => {
  it('merge sums page counts and pads odd files', async () => {
    const [out] = await merge.run([{ name: 'a.pdf', bytes: await blank(3) }, { name: 'b.pdf', bytes: await blank(2) }], { addBlankForOdd: true }, noop)
    expect((await PDFDocument.load(out!.bytes)).getPageCount()).toBe(6)
  })
  it('rotate only touches selected pages', async () => {
    const [out] = await rotate.run([{ name: 'a.pdf', bytes: await blank(3) }], { angle: 90, pages: '2' }, noop)
    const doc = await PDFDocument.load(out!.bytes)
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 0])
  })
  it('page numbers keep page count', async () => {
    const [out] = await pageNumbers.run([{ name: 'a.pdf', bytes: await blank(4) }], {}, noop)
    expect((await PDFDocument.load(out!.bytes)).getPageCount()).toBe(4)
    expect(formatNumber('Page {n} of {total}', 2, 9)).toBe('Page 2 of 9')
  })
})
