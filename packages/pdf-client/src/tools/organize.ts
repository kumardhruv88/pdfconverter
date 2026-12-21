import { degrees, PDFDocument } from 'pdf-lib'
import { copyInfo, copyPages } from '../copy-pages'
import { loadPdf, savePdf, stem } from '../load'
import { ToolError, type ClientTool } from '../types'

/**
 * order: 1-based source page numbers in the new order (repeat = duplicate, omit = delete, 0 = blank page).
 * rotations: extra rotation per entry of `order` (0/90/180/270).
 */
type Opts = { order?: number[]; rotations?: number[] }

export const organize: ClientTool<Opts> = {
  id: 'organize',
  async run(files, { order, rotations = [] }, progress) {
    const f = files[0]!
    const src = await loadPdf(f.bytes)
    const count = src.getPageCount()
    const plan = order ?? [...Array(count).keys()].map((i) => i + 1)
    if (!plan.length) throw new ToolError('VALIDATION_ERROR', 'Keep at least one page')
    if (plan.some((n) => !Number.isInteger(n) || n < 0 || n > count)) {
      throw new ToolError('VALIDATION_ERROR', `Pages must be between 1 and ${count}`)
    }
    const out = await PDFDocument.create({ updateMetadata: false })
    copyInfo(src, out)
    const copied = copyPages(src, out, plan.filter((n) => n > 0).map((n) => n - 1))
    let c = 0
    for (const [i, n] of plan.entries()) {
      let page
      if (n === 0) {
        const ref = src.getPage(0).getSize()
        page = out.addPage([ref.width, ref.height])
      } else {
        page = out.addPage(copied[c++]!)
      }
      const extra = rotations[i] ?? 0
      if (extra) page.setRotation(degrees((page.getRotation().angle + extra) % 360))
      progress((i + 1) / plan.length, 'Arranging pages')
    }
    return [{ name: `${stem(f.name)}_organized.pdf`, bytes: await savePdf(out), mime: 'application/pdf' }]
  },
}
