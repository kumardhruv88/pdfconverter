import { describe, expect, it } from 'vitest'
import { fitPicture, fitText } from './sign-places'

const page = { width: 600, height: 800 }
const place = { x: 0.1, y: 0.5, w: 0.3, h: 0.05 } // 180 x 40 points

describe('filling a place', () => {
  it.each([
    ['wide', { width: 900, height: 100 }, { w: 180, h: 20 }],
    ['tall', { width: 100, height: 200 }, { w: 20, h: 40 }],
  ])('keeps a %s signature in proportion and inside', (_, picture, points) => {
    const b = fitPicture(place, picture, page)
    expect(b.w * page.width).toBeCloseTo(points.w)
    expect(b.h * page.height).toBeCloseTo(points.h)
    expect(b.x).toBeGreaterThanOrEqual(place.x - 1e-9)
    expect(b.y + b.h).toBeCloseTo(place.y + place.h)
  })

  it('writes smaller when the text is long, but never too small to read', () => {
    expect(fitText(place, '31/12/2026', page).size).toBe(14)
    expect(fitText(place, 'Maximiliane von Hohenstein-Lichtenberg', page).size).toBe(8)
    expect(fitText(place, 'x'.repeat(80), page).size).toBe(6)
  })

  it('keeps the text on the page', () => {
    const { y, size } = fitText({ x: 0, y: 0.999, w: 0.2, h: 0.001 }, 'Asha', page)
    expect(y + (size * 1.25) / page.height).toBeLessThanOrEqual(1)
  })
})
