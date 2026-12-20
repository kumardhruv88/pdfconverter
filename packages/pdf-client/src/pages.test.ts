import { describe, expect, it } from 'vitest'
import { parsePageRange } from './pages'

describe('parsePageRange', () => {
  it('handles all, singles, ranges and open ends', () => {
    expect(parsePageRange('all', 3)).toEqual([0, 1, 2])
    expect(parsePageRange('1-2, 5, 7-', 8)).toEqual([0, 1, 4, 6, 7])
  })
  it('rejects out-of-bounds and garbage', () => {
    expect(() => parsePageRange('0-2', 5)).toThrow()
    expect(() => parsePageRange('3-9', 5)).toThrow()
    expect(() => parsePageRange('a-b', 5)).toThrow()
  })
})
