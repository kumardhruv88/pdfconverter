import { ToolError } from './types'

/**
 * Parse a page selection like "1-3, 5, 8-" (1-based, open-ended ranges allowed) into
 * sorted, unique 0-based indices. "all" or "" selects every page.
 */
export function parsePageRange(spec: string, pageCount: number): number[] {
  const s = spec.trim().toLowerCase()
  if (s === '' || s === 'all') return [...Array(pageCount).keys()]
  const out = new Set<number>()
  for (const part of s.split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d*)\s*)?$/.exec(part)
    if (!m) throw new ToolError('VALIDATION_ERROR', `Invalid range "${part.trim()}"`)
    const start = Number(m[1])
    const end = m[2] === undefined ? start : m[2] === '' ? pageCount : Number(m[2])
    if (start < 1 || end > pageCount || start > end) {
      throw new ToolError('VALIDATION_ERROR', `Range "${part.trim()}" is outside 1-${pageCount}`)
    }
    for (let p = start; p <= end; p++) out.add(p - 1)
  }
  return [...out].sort((a, b) => a - b)
}
