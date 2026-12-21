import { expect, it } from 'vitest'
import { differentCells } from './diff-image'

const white = () => new Uint8ClampedArray(30 * 20 * 4).fill(255)

it('marks the squares that changed and ignores noise', () => {
  const [a, b] = [white(), white()]
  b[0] = 240 // rendering noise
  for (let x = 12; x < 18; x++) b.set([0, 0, 0, 255], (15 * 30 + x) * 4)
  expect(differentCells(a, b, 30, 20)).toEqual([[10, 10]])
  expect(differentCells(a, a, 30, 20)).toEqual([])
})
