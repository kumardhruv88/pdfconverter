import { PDFDocument } from 'pdf-lib'
import { copyInfo, copyPages } from '../copy-pages'
import { loadPdf, savePdf, stem } from '../load'
import { parsePageRange } from '../pages'
import { ToolError, type ClientTool, type Output } from '../types'

type Opts = { mode?: 'ranges' | 'every' | 'extract'; ranges?: string; every?: number }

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

export const split: ClientTool<Opts> = {
  id: 'split',
  async run(files, options, progress) {
    const f = files[0]!
    const src = await loadPdf(f.bytes)
    const groups = splitGroups(src.getPageCount(), options)
    const outputs: Output[] = []
    for (const [i, group] of groups.entries()) {
      const doc = await PDFDocument.create({ updateMetadata: false })
      copyInfo(src, doc)
      copyPages(src, doc, group).forEach((p) => doc.addPage(p))
      const first = group[0]! + 1
      const last = group[group.length - 1]! + 1
      const label = first === last ? `p${first}` : `p${first}-${last}`
      outputs.push({ name: `${stem(f.name)}_${label}.pdf`, bytes: await savePdf(doc), mime: 'application/pdf' })
      progress((i + 1) / groups.length, `Part ${i + 1} of ${groups.length}`)
    }
    return outputs
  },
}
