import { rgb, StandardFonts } from 'pdf-lib'
import { loadPdf, savePdf, stem } from '../load'
import { parsePageRange } from '../pages'
import type { ClientTool } from '../types'

type Position = 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right' | 'top-left'
type Opts = { position?: Position; start?: number; format?: string; pages?: string; skipFirst?: boolean; size?: number }

export const formatNumber = (format: string, n: number, total: number) =>
  format.replaceAll('{n}', String(n)).replaceAll('{total}', String(total))

export const pageNumbers: ClientTool<Opts> = {
  id: 'page-numbers',
  async run(files, o, progress) {
    const { position = 'bottom-center', start = 1, format = '{n}', pages = 'all', skipFirst = false, size = 11 } = o
    const f = files[0]!
    const doc = await loadPdf(f.bytes)
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const all = doc.getPages()
    const selected = parsePageRange(pages, all.length).filter((i) => !(skipFirst && i === 0))
    const margin = 28
    selected.forEach((idx, k) => {
      const page = all[idx]!
      const { width, height } = page.getSize()
      const text = formatNumber(format, start + k, start + selected.length - 1)
      const w = font.widthOfTextAtSize(text, size)
      const x = position.endsWith('left') ? margin : position.endsWith('right') ? width - margin - w : (width - w) / 2
      const y = position.startsWith('top') ? height - margin - size : margin
      page.drawText(text, { x, y, size, font, color: rgb(0.1, 0.1, 0.12) })
      progress((k + 1) / selected.length, 'Numbering pages')
    })
    return [{ name: `${stem(f.name)}_numbered.pdf`, bytes: await savePdf(doc), mime: 'application/pdf' }]
  },
}
