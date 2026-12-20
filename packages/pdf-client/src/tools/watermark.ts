import { degrees, rgb, StandardFonts } from 'pdf-lib'
import { loadPdf, savePdf, stem } from '../load'
import { parsePageRange } from '../pages'
import type { ClientTool, Output } from '../types'

type Opts = { text?: string; opacity?: number; rotation?: number; position?: 'center' | 'tiled' | 'top' | 'bottom'; pages?: string }

export const watermark: ClientTool<Opts> = {
  id: 'watermark',
  async run(files, o, progress) {
    const { text = 'CONFIDENTIAL', opacity = 0.3, rotation = 45, position = 'center', pages = 'all' } = o
    const outputs: Output[] = []
    for (const [i, f] of files.entries()) {
      const doc = await loadPdf(f.bytes)
      const font = await doc.embedFont(StandardFonts.HelveticaBold)
      const all = doc.getPages()
      for (const idx of parsePageRange(pages, all.length)) {
        const page = all[idx]!
        const { width, height } = page.getSize()
        const size = Math.min(width, height) / Math.max(6, text.length * 0.6)
        const w = font.widthOfTextAtSize(text, size)
        const draw = (x: number, y: number) =>
          page.drawText(text, { x, y, size, font, color: rgb(0.45, 0.45, 0.5), opacity, rotate: degrees(rotation) })
        if (position === 'tiled') {
          for (let y = 0; y < height; y += size * 4) for (let x = -w / 2; x < width; x += w * 1.5) draw(x, y)
        } else {
          const y = position === 'top' ? height - size * 2 : position === 'bottom' ? size : height / 2
          draw((width - w) / 2, y)
        }
      }
      outputs.push({ name: `${stem(f.name)}_watermarked.pdf`, bytes: await savePdf(doc), mime: 'application/pdf' })
      progress((i + 1) / files.length, `Watermarked ${f.name}`)
    }
    return outputs
  },
}
