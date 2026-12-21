import { StandardFonts } from 'pdf-lib'
import { displaySize } from '../geometry'
import { loadPdf, savePdf, stem } from '../load'
import { parsePageRange } from '../pages'
import { makeStamp } from '../stamp'
import { ToolError, type ClientTool, type Output } from '../types'

type Opts = { text?: string; opacity?: number; rotation?: number; position?: 'center' | 'tiled' | 'top' | 'bottom'; pages?: string }

const CAPITAL = 0.72 // height of a capital letter at size 1

export const watermark: ClientTool<Opts> = {
  id: 'watermark',
  async run(files, o, progress) {
    const { opacity = 0.3, rotation = 45, position = 'center', pages = 'all' } = o
    const text = (o.text ?? 'CONFIDENTIAL').replace(/\s+/g, ' ').trim()
    if (!text) throw new ToolError('VALIDATION_ERROR', 'the watermark has no text')
    const angle = (rotation * Math.PI) / 180
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
    const outputs: Output[] = []
    for (const [i, f] of files.entries()) {
      const doc = await loadPdf(f.bytes)
      const stamp = await makeStamp(doc, await doc.embedFont(StandardFonts.HelveticaBold), text, [0.45, 0.45, 0.5], true)
      // the space the turned text takes at size 1
      const boxW = Math.abs(stamp.unit * cos) + Math.abs(CAPITAL * sin)
      const boxH = Math.abs(stamp.unit * sin) + Math.abs(CAPITAL * cos)
      const all = doc.getPages()
      for (const idx of parsePageRange(pages, all.length)) {
        const page = all[idx]!
        const { width, height } = displaySize(page)
        const largest = Math.min(width, height) / (position === 'tiled' ? 16 : 6)
        const size = Math.min(largest, (width * 0.9) / boxW, (height * 0.9) / boxH)
        const centred = (cx: number, cy: number) =>
          stamp.draw(page, cx - ((stamp.unit * cos - CAPITAL * sin) / 2) * size, cy - ((stamp.unit * sin + CAPITAL * cos) / 2) * size, size, {
            angle: rotation,
            opacity,
          })
        if (position === 'tiled') {
          const stepX = (boxW + 2) * size
          const stepY = (boxH + 2) * size
          for (let y = stepY / 2; y < height + stepY / 2; y += stepY) for (let x = stepX / 2; x < width + stepX / 2; x += stepX) centred(x, y)
        } else {
          const edge = (boxH / 2) * size + height * 0.05
          centred(width / 2, position === 'top' ? height - edge : position === 'bottom' ? edge : height / 2)
        }
      }
      outputs.push({ name: `${stem(f.name)}_watermarked.pdf`, bytes: await savePdf(doc), mime: 'application/pdf' })
      progress((i + 1) / files.length, `Watermarked ${f.name}`)
    }
    return outputs
  },
}
