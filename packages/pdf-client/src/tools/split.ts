import { PDFDocument } from 'pdf-lib'
import { copyInfo, copyPages } from '../copy-pages'
import { loadPdf, savePdf, stem } from '../load'
import { parsePageRange } from '../pages'
import { ToolError, type ClientTool, type Output } from '../types'

type Opts = { mode?: 'ranges' | 'every' | 'extract' | 'size'; ranges?: string; every?: number; maxMb?: number }

/** Split a page list into groups according to the mode (0-based indices). */
export function splitGroups(pageCount: number, { mode = 'ranges', ranges = 'all', every = 1 }: Opts): number[][] {
  if (mode === 'every') {
    if (!Number.isInteger(every) || every < 1) throw new ToolError('VALIDATION_ERROR', 'Every must be at least 1')
    const groups: number[][] = []
    for (let i = 0; i < pageCount; i += every) groups.push([...Array(Math.min(every, pageCount - i)).keys()].map((k) => i + k))
    return groups
  }
  if (mode === 'extract') return [parsePageRange(ranges, pageCount)]
  // ranges: each comma-separated part becomes its own file; "all" = one file per page
  if (ranges.trim().toLowerCase() === 'all' || ranges.trim() === '') return [...Array(pageCount).keys()].map((i) => [i])
  return ranges.split(',').map((part) => parsePageRange(part, pageCount))
}

/**
 * As many pages in a row as fit. Sizes only show once a part is written, so it writes parts of different
 * lengths and closes in on the longest one that fits. A single page that is too big gets a file of its own.
 */
export async function groupsBySize(count: number, fits: (pages: number[]) => Promise<boolean>): Promise<number[][]> {
  const run = (from: number, n: number) => [...Array(n).keys()].map((k) => from + k)
  const groups: number[][] = []
  let guess = Math.min(count, 8)
  for (let from = 0; from < count; ) {
    const left = count - from
    let good = 1
    let bad = left + 1
    let n = Math.min(guess, left)
    while (good + 1 < bad) {
      if (n > good && n < bad) {
        if (await fits(run(from, n))) good = n
        else bad = n
      }
      n = bad > left ? Math.min(left, good * 2) : Math.floor((good + bad) / 2)
      if (good === left) break
    }
    groups.push(run(from, good))
    from += good
    guess = good
  }
  return groups
}

export const split: ClientTool<Opts> = {
  id: 'split',
  async run(files, options, progress) {
    const f = files[0]!
    const src = await loadPdf(f.bytes)
    const part = async (group: number[]) => {
      const doc = await PDFDocument.create({ updateMetadata: false })
      copyInfo(src, doc)
      copyPages(src, doc, group).forEach((p) => doc.addPage(p))
      return savePdf(doc)
    }
    let groups: number[][]
    if (options.mode === 'size') {
      const limit = (options.maxMb ?? 10) * 1_048_576
      if (!(limit > 0)) throw new ToolError('VALIDATION_ERROR', 'the size must be more than 0')
      groups = await groupsBySize(src.getPageCount(), async (g) => {
        progress(Math.min(0.5, (g[0]! / src.getPageCount()) * 0.5), 'Measuring')
        return (await part(g)).length <= limit
      })
    } else groups = splitGroups(src.getPageCount(), options)
    const outputs: Output[] = []
    for (const [i, group] of groups.entries()) {
      const first = group[0]! + 1
      const last = group[group.length - 1]! + 1
      const label = first === last ? `p${first}` : `p${first}-${last}`
      outputs.push({ name: `${stem(f.name)}_${label}.pdf`, bytes: await part(group), mime: 'application/pdf' })
      progress((i + 1) / groups.length, `Part ${i + 1} of ${groups.length}`)
    }
    return outputs
  },
}
