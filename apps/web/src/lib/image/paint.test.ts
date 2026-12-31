import { describe, expect, it } from 'vitest'
import { wrap } from './paint'
import { combine, distinct, tiles } from './vision'

it('wrap keeps lines short, but never loses a word', () => {
  expect(wrap('one two three four', (l) => l.length <= 8)).toEqual(['one two', 'three', 'four'])
  expect(wrap('unbelievably long', (l) => l.length <= 5)).toEqual(['unbelievably', 'long'])
  expect(wrap('   ', () => true)).toEqual([])
})

describe('faces', () => {
  it('counts a face once when several parts of the picture show it', () => {
    const face = { x: 0.4, y: 0.4, w: 0.1, h: 0.1 }
    expect(distinct([face, { ...face, x: 0.41, w: 0.12 }, { ...face, x: 0.8 }])).toHaveLength(2)
  })
  it('looks at every part of a big picture', () => {
    const all = tiles(3000, 2000)
    expect(all).toHaveLength(14)
    for (const t of all) expect(Math.max(t.x + t.w, t.y + t.h)).toBeLessThanOrEqual(1.0001)
    expect(tiles(400, 300)).toHaveLength(1)
  })
})

it('combine adds objects and takes them away', () => {
  const mask = (...v: number[]) => ({ data: Float32Array.from(v), width: v.length, height: 1 })
  const cat = combine(null, mask(1, 0, 0), true)
  const both = combine(cat, mask(0, 1, 0), true)
  expect([...both.data]).toEqual([1, 1, 0])
  expect([...combine(both, mask(1, 0, 0), false).data]).toEqual([0, 1, 0])
  expect([...combine(null, mask(0, 0, 1), false).data]).toEqual([1, 1, 0]) // everything except this
})
