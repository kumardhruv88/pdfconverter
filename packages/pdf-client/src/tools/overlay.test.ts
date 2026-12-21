import { degrees, PDFDocument } from 'pdf-lib'
import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { displayMatrix, displaySize, toPageRect } from '../geometry'
import { clientTools } from '../index'
import type { Item } from './overlay'

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

async function pdf(angle = 0, crop?: [number, number, number, number]) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([200, 400])
  page.setRotation(degrees(angle))
  if (crop) page.setCropBox(...crop)
  return { page, input: [{ name: 'a.pdf', bytes: (await doc.save()).slice().buffer as ArrayBuffer }] }
}
const run = (id: string, input: Awaited<ReturnType<typeof pdf>>['input'], options: object) => clientTools[id]!.run(input, options, () => {})

describe('geometry', () => {
  // top-left 20x10 pt of what the user sees, on a page cropped to 10,20 + 100x300
  it.each([
    [0, { x: 10, y: 310, width: 20, height: 10 }],
    [90, { x: 10, y: 20, width: 10, height: 20 }],
    [180, { x: 90, y: 20, width: 20, height: 10 }],
    [270, { x: 100, y: 300, width: 10, height: 20 }],
  ])('maps the displayed corner at %i degrees', async (angle, expected) => {
    const { page } = await pdf(angle, [10, 20, 100, 300])
    expect(displaySize(page)).toEqual(angle % 180 ? { width: 300, height: 100 } : { width: 100, height: 300 })
    expect(toPageRect(page, { x: 0, y: 0, w: 20, h: 10 })).toEqual(expected)
    const [a, b, c, d] = displayMatrix(page)
    expect(a * d - b * c).toBe(1) // a pure rotation: nothing gets mirrored or scaled
  })
})

describe('crop', () => {
  it('keeps the drawn area of a rotated page', async () => {
    const { input } = await pdf(90)
    const [out] = await run('crop', input, { box: { x: 0, y: 0, w: 0.5, h: 0.5 } })
    const page = (await PDFDocument.load(out!.bytes)).getPage(0)
    expect(page.getCropBox()).toEqual({ x: 0, y: 0, width: 100, height: 200 })
    expect(displaySize(page)).toEqual({ width: 200, height: 100 })
  })
  it('needs an area', async () => {
    await expect(run('crop', (await pdf()).input, {})).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  })
})

describe('edit and sign', () => {
  const at = { page: 1, x: 0.1, y: 0.1, w: 0.3, h: 0.1 }
  const items: Item[] = [
    { ...at, type: 'text', text: 'Hello\nworld', size: 12, color: '#112233', font: 'serif', bold: true },
    { ...at, type: 'image', bytes: PNG, format: 'png' },
    { ...at, type: 'image', bytes: PNG, format: 'png' },
    { ...at, type: 'rect', color: '#ff0000', stroke: 2 },
    { ...at, type: 'ellipse', color: '#ff0000', stroke: 2, fill: true },
    { ...at, type: 'highlight' },
    { ...at, type: 'whiteout' },
    { ...at, type: 'arrow', color: '#000000', stroke: 1, flip: true, reverse: true },
    { ...at, type: 'pen', color: '#000000', stroke: 1, points: [[0.1, 0.1], [0.2, 0.2], [0.3, 0.1]] },
  ]
  it.each([0, 90, 180, 270])('places every kind of object at %i degrees', async (angle) => {
    const [out] = await run('edit', (await pdf(angle)).input, { items })
    expect(out!.name).toBe('a_edited.pdf')
    expect((await PDFDocument.load(out!.bytes)).getPageCount()).toBe(1)
    if (process.env.OVERLAY_OUT) writeFileSync(`${process.env.OVERLAY_OUT}/o${angle}.pdf`, out!.bytes)
  })
  it('explains what went wrong', async () => {
    const { input } = await pdf()
    const text = (t: string) => ({ items: [{ ...at, type: 'text', text: t, size: 12, color: '#000000' }] })
    await expect(run('sign', input, {})).rejects.toMatchObject({ code: 'NOTHING_PLACED' })
    await expect(run('edit', input, text('नमस्ते'))).rejects.toMatchObject({ code: 'UNSUPPORTED_TEXT' })
    await expect(run('edit', input, { items: [{ ...items[0], page: 9 }] })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  })
})
