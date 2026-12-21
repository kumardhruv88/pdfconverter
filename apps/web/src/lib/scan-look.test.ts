import { expect, it } from 'vitest'
import { applyLook, type Look } from './scan-look'

/** Paper that gets darker to the right, with a dark line of "ink" across it. */
function photo() {
  const [w, h] = [400, 100]
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const paper = 220 - x * 0.3
      const v = y >= 48 && y < 51 ? paper * 0.25 : paper
      data.set([v, v, v, 255], (y * w + x) * 4)
    }
  }
  return { data, w, h, at: (x: number, y: number) => data[(y * w + x) * 4]! }
}

it.each<Look>(['clean', 'black-and-white'])('%s removes the shadow and keeps the ink', (look) => {
  const p = photo()
  applyLook(p.data, p.w, p.h, look)
  for (const x of [5, 200, 395]) {
    expect(p.at(x, 10)).toBeGreaterThan(235)
    expect(p.at(x, 49)).toBeLessThan(90)
  }
})

it('original changes nothing', () => {
  const [p, q] = [photo(), photo()]
  applyLook(p.data, p.w, p.h, 'original')
  expect(p.data).toEqual(q.data)
})
