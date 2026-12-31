import { degrees, PDFDocument } from 'pdf-lib'
import { copyInfo, copyPages } from '../copy-pages'
import { loadPdf, savePdf, stem } from '../load'
import { ToolError, type ClientTool } from '../types'

/**
 * order: 1-based source page numbers in the new order (repeat = duplicate, omit = delete, 0 = blank page).
 * rotations: extra rotation per entry of `order` (0/90/180/270).
 * sources: which file each entry comes from (0 = the first, also when it is left out).
 */
type Opts = { order?: number[]; rotations?: number[]; sources?: number[] }

export const organize: ClientTool<Opts> = {
  id: 'organize',
  async run(files, { order, rotations = [], sources = [] }, progress) {
    const f = files[0]!
    const docs: PDFDocument[] = []
    for (const file of files) docs.push(await loadPdf(file.bytes))
    const src = docs[0]!
    const count = src.getPageCount()
    const plan = order ?? [...Array(count).keys()].map((i) => i + 1)
    if (!plan.length) throw new ToolError('VALIDATION_ERROR', 'Keep at least one page')
    const from = plan.map((_, i) => sources[i] ?? 0)
    if (plan.some((n, i) => !Number.isInteger(n) || n < 0 || !docs[from[i]!] || n > docs[from[i]!]!.getPageCount())) {
      throw new ToolError('VALIDATION_ERROR', 'a page that does not exist')
    }
    const out = await PDFDocument.create({ updateMetadata: false })
    copyInfo(src, out)
    const copied = docs.map((doc, d) => copyPages(doc, out, plan.flatMap((n, i) => (n > 0 && from[i] === d ? [n - 1] : []))))
    for (const [i, n] of plan.entries()) {
      let page
      if (n === 0) {
        const ref = src.getPage(0).getSize()
        page = out.addPage([ref.width, ref.height])
      } else {
        page = out.addPage(copied[from[i]!]!.shift()!)
      }
      const extra = rotations[i] ?? 0
      if (extra) page.setRotation(degrees((page.getRotation().angle + extra) % 360))
      progress((i + 1) / plan.length, 'Arranging pages')
    }
    return [{ name: `${stem(f.name)}_organized.pdf`, bytes: await savePdf(out), mime: 'application/pdf' }]
  },
}
