import { describe, expect, it } from 'vitest'
import { boxBetween, moveBox, resizeBox } from './boxes'
import { findContent } from './content-box'
import { isLatin } from './overlay-prep'

const box = { x: 0.1, y: 0.1, w: 0.2, h: 0.1 }

describe('boxes', () => {
  it('stay on the page when moved or resized', () => {
    expect(moveBox(box, 5, -5)).toEqual({ x: 0.8, y: 0, w: 0.2, h: 0.1 })
    expect(resizeBox(box, 5, 5)).toEqual({ x: 0.1, y: 0.1, w: 0.9, h: 0.9 })
    expect(resizeBox(box, -5, -5)).toMatchObject({ w: 0.01, h: 0.01 })
  })
  it('keep the shape of pictures, also at the page edge', () => {
    const r = resizeBox({ x: 0, y: 0.5, w: 0.2, h: 0.4 }, 0.8, 0, 0.5)
    expect(r.w / r.h).toBeCloseTo(0.5)
    expect(r.y + r.h).toBeLessThanOrEqual(1)
  })
  it('can be dragged in any direction', () => {
    const b = boxBetween([0.5, 0.6], [0.2, 1.4])
    expect(b.x).toBeCloseTo(0.2)
    expect(b.w).toBeCloseTo(0.3)
    expect(b.y + b.h).toBeCloseTo(1)
  })
})

describe('findContent', () => {
  it('finds the ink and reports blank pages', () => {
    const px = new Uint8ClampedArray(10 * 10 * 4).fill(255)
    expect(findContent(px, 10, 10)).toBeNull()
    px[(3 * 10 + 2) * 4] = 0
    px[(6 * 10 + 7) * 4] = 0
    const b = findContent(px, 10, 10, 0)!
    expect([b.x, b.y, b.w, b.h].map((n) => Math.round(n * 10))).toEqual([2, 3, 6, 4])
  })
})

it('knows which text the standard fonts can write', () => {
  expect(isLatin('Café – 12 €\n“ok”')).toBe(true)
  expect(isLatin('नमस्ते')).toBe(false)
  expect(isLatin('✓')).toBe(false)
})
