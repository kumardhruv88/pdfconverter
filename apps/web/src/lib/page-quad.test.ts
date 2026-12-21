import { expect, it } from 'vitest'
import { findPage, flatSize, flatten, isConvex, unitToQuad, WHOLE, type Quad } from './page-quad'

const [W, H] = [300, 400]
const SHEET: Quad = [[0.2, 0.15], [0.8, 0.1], [0.9, 0.85], [0.1, 0.9]]

/** A white sheet with lines of text on a dark, uneven table. The sheet's right half is blue-ish. */
function photo(quad = SHEET, table = 70) {
  const data = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i++) data.set([table + (i % 17), table, table, 255], i * 4)
  const map = unitToQuad(quad)
  for (let v = 0; v < 1; v += 1 / 900) {
    for (let u = 0; u < 1; u += 1 / 700) {
      const [x, y] = map(u, v)
      const ink = u > 0.1 && u < 0.9 && v > 0.1 && v < 0.9 && Math.floor(v * 40) % 4 === 0
      data.set(ink ? [40, 40, 40, 255] : u < 0.5 ? [235, 235, 235, 255] : [200, 210, 250, 255], (Math.floor(y * H) * W + Math.floor(x * W)) * 4)
    }
  }
  return data
}

it('finds the corners of a tilted sheet with text on it', () => {
  const quad = findPage(photo(), W, H)!
  quad.forEach((p, i) => {
    expect(Math.abs(p[0] - SHEET[i]![0])).toBeLessThan(0.02)
    expect(Math.abs(p[1] - SHEET[i]![1])).toBeLessThan(0.02)
  })
})

it('gives up when there is no clear sheet', () => {
  expect(findPage(new Uint8ClampedArray(W * H * 4).fill(200), W, H)).toBeNull()
  expect(findPage(photo([[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]]), W, H)).toBeNull() // too small
})

it('maps corners to corners and straightens the sheet', () => {
  const map = unitToQuad(SHEET)
  ;[[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
    expect(map(u!, v!)[0]).toBeCloseTo(SHEET[i]![0])
    expect(map(u!, v!)[1]).toBeCloseTo(SHEET[i]![1])
  })
  const [w, h] = flatSize(SHEET, W, H)
  const out = flatten(photo(), W, H, SHEET, w, h)
  const at = (u: number, v: number) => out[(Math.floor(v * h) * w + Math.floor(u * w)) * 4]!
  for (const [u, v] of [[0.03, 0.03], [0.03, 0.97]] as const) expect(at(u, v)).toBeGreaterThan(215)
  for (const [u, v] of [[0.97, 0.03], [0.97, 0.97]] as const) expect(Math.abs(at(u, v) - 200)).toBeLessThan(15)
})

it('keeps a full photo as it is', () => {
  const data = photo()
  expect(flatten(data, W, H, WHOLE, W, H)).toEqual(data)
  expect(flatSize(WHOLE, 4000, 3000, 2000)).toEqual([2000, 1500])
})

it('knows crossed corners', () => {
  expect(isConvex(SHEET)).toBe(true)
  expect(isConvex([SHEET[1], SHEET[0], SHEET[2], SHEET[3]])).toBe(false)
})
