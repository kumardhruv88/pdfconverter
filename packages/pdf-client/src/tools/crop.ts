import { loadPdf, savePdf, stem } from '../load'
import { parsePageRange } from '../pages'
import { ToolError, type ClientTool } from '../types'
import { displaySize, toPageRect, type Box } from '../geometry'

/**
 * Sets the CropBox: lossless and reversible. The hidden part is still in the file (docs/05), so the UI
 * points to Redact for removing content.
 */
export const crop: ClientTool<{ box?: Box; pages?: string }> = {
  id: 'crop',
  async run(files, { box, pages = 'all' }, progress) {
    if (!box || !(box.w > 0.01) || !(box.h > 0.01)) throw new ToolError('VALIDATION_ERROR', 'crop area is missing or too small')
    const f = files[0]!
    const doc = await loadPdf(f.bytes)
    const all = doc.getPages()
    for (const idx of parsePageRange(pages, all.length)) {
      const page = all[idx]!
      const { width, height } = displaySize(page)
      const r = toPageRect(page, { x: box.x * width, y: box.y * height, w: box.w * width, h: box.h * height })
      page.setCropBox(r.x, r.y, r.width, r.height)
    }
    progress(1, 'Cropped')
    return [{ name: `${stem(f.name)}_cropped.pdf`, bytes: await savePdf(doc), mime: 'application/pdf' }]
  },
}
