import { degrees } from 'pdf-lib'
import { loadPdf, savePdf, stem } from '../load'
import { parsePageRange } from '../pages'
import type { ClientTool, Output } from '../types'

/** Lossless: only changes each page's /Rotate entry. */
export const rotate: ClientTool<{ angle?: 90 | 180 | 270; pages?: string }> = {
  id: 'rotate',
  async run(files, { angle = 90, pages = 'all' }, progress) {
    const outputs: Output[] = []
    for (const [i, f] of files.entries()) {
      const doc = await loadPdf(f.bytes)
      const all = doc.getPages()
      for (const idx of parsePageRange(pages, all.length)) {
        const page = all[idx]!
        page.setRotation(degrees((page.getRotation().angle + angle) % 360))
      }
      outputs.push({ name: `${stem(f.name)}_rotated.pdf`, bytes: await savePdf(doc), mime: 'application/pdf' })
      progress((i + 1) / files.length, `Rotated ${f.name}`)
    }
    return outputs
  },
}
