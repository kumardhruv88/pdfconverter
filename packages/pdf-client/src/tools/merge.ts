import { PDFDocument } from 'pdf-lib'
import { copyPages } from '../copy-pages'
import { loadPdf, savePdf } from '../load'
import type { ClientTool } from '../types'

export const merge: ClientTool<{ addBlankForOdd?: boolean }> = {
  id: 'merge',
  async run(files, options, progress) {
    const out = await PDFDocument.create({ updateMetadata: false })
    for (const [i, f] of files.entries()) {
      const src = await loadPdf(f.bytes)
      const pages = copyPages(src, out, src.getPageIndices())
      pages.forEach((p) => out.addPage(p))
      if (options.addBlankForOdd && pages.length % 2 === 1) {
        const last = pages[pages.length - 1]!
        out.addPage([last.getWidth(), last.getHeight()])
      }
      progress((i + 1) / files.length, `Added ${f.name}`)
    }
    return [{ name: 'merged.pdf', bytes: await savePdf(out), mime: 'application/pdf' }]
  },
}
