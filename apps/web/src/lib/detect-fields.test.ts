import { expect, it } from 'vitest'
import { detectFields, labelFor } from './detect-fields'

const [W, H] = [1000, 1400]
function page() {
  const data = new Uint8ClampedArray(W * H * 4).fill(255)
  const fill = (x: number, y: number, w: number, h: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) data.set([0, 0, 0, 255], (j * W + i) * 4)
  }
  const box = (x: number, y: number, w: number, h: number, t = 2) => {
    fill(x, y, w, t)
    fill(x, y + h - t, w, t)
    fill(x, y, t, h)
    fill(x + w - t, y, t, h)
  }
  return { data, fill, box, found: () => detectFields(data, W, H).map((s) => s.kind) }
}

it('finds a writing line, a box, a big box and a tick box', () => {
  const p = page()
  p.fill(200, 200, 400, 2)
  p.box(200, 300, 400, 40)
  p.box(200, 400, 600, 200)
  p.box(200, 700, 18, 18)
  expect(p.found()).toEqual(['text', 'text', 'multiline', 'checkbox'])
  const [line] = detectFields(p.data, W, H)
  expect(line!.x).toBeCloseTo(0.203, 2)
  expect(line!.y + line!.h).toBeCloseTo(199 / H, 2)
})

it('splits a table row into cells', () => {
  const p = page()
  p.box(100, 200, 600, 40)
  p.fill(300, 200, 2, 40)
  p.fill(500, 200, 2, 40)
  expect(p.found()).toEqual(['text', 'text', 'text'])
})

it('leaves underlined text, dividers, filled bars and ticked boxes alone', () => {
  const p = page()
  p.fill(200, 200, 400, 2)
  for (let x = 200; x < 600; x += 12) p.fill(x, 182, 6, 14) // letters on the line
  p.fill(50, 400, 900, 2)
  p.fill(100, 600, 700, 30)
  p.box(200, 700, 18, 18)
  p.fill(205, 705, 8, 8)
  expect(p.found()).toEqual([])
})

it('joins underscores with tiny gaps', () => {
  const p = page()
  for (let x = 200; x < 500; x += 12) p.fill(x, 200, 11, 2)
  expect(p.found()).toEqual(['text'])
})

it('names fields after the text next to them', () => {
  const word = (text: string, x: number, y: number) => ({ text, x, y, w: 0.1, h: 0.012 })
  const words = [word('Full name:', 0.08, 0.1), word('I agree', 0.24, 0.5), word('Address *', 0.2, 0.275)]
  expect(labelFor({ kind: 'text', x: 0.2, y: 0.095, w: 0.4, h: 0.02 }, words)).toBe('Full name')
  expect(labelFor({ kind: 'checkbox', x: 0.2, y: 0.498, w: 0.018, h: 0.013 }, words)).toBe('I agree')
  expect(labelFor({ kind: 'multiline', x: 0.2, y: 0.3, w: 0.6, h: 0.1 }, words)).toBe('Address')
  expect(labelFor({ kind: 'text', x: 0.2, y: 0.8, w: 0.4, h: 0.02 }, words)).toBe('')
})
