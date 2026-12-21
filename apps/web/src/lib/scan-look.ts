export type Look = 'original' | 'clean' | 'black-and-white'

/**
 * Makes a photo of paper look like a scan: evens out shadows by comparing each spot with the
 * brightness of the paper around it. Changes the pixels in place.
 */
export function applyLook(data: Uint8ClampedArray, width: number, height: number, look: Look): void {
  if (look === 'original') return
  const cell = Math.max(8, Math.round(Math.max(width, height) / 40))
  const cols = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const light = (i: number) => 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!

  // paper brightness per cell: the 80th percentile ignores the ink
  const paper = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const histogram = new Uint32Array(256)
      let n = 0
      for (let y = r * cell; y < Math.min(height, (r + 1) * cell); y += 2) {
        for (let x = c * cell; x < Math.min(width, (c + 1) * cell); x += 2) {
          histogram[Math.round(light((y * width + x) * 4))]!++
          n++
        }
      }
      let v = 255
      for (let left = n * 0.2; v > 0 && (left -= histogram[v]!) > 0; ) v--
      paper[r * cols + c] = Math.max(60, v) // a dark picture is not dark paper
    }
  }
  const at = (r: number, c: number) => paper[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c))]!

  for (let y = 0; y < height; y++) {
    const fr = y / cell - 0.5
    const r = Math.floor(fr)
    const wr = fr - r
    for (let x = 0; x < width; x++) {
      const fc = x / cell - 0.5
      const c = Math.floor(fc)
      const wc = fc - c
      const base = (at(r, c) * (1 - wc) + at(r, c + 1) * wc) * (1 - wr) + (at(r + 1, c) * (1 - wc) + at(r + 1, c + 1) * wc) * wr
      const i = (y * width + x) * 4
      if (look === 'clean') {
        const gain = 250 / base
        for (let k = 0; k < 3; k++) data[i + k] = (data[i + k]! * gain - 128) * 1.15 + 134
      } else {
        const v = ((light(i) / base) * 255 - 165) * 3.2 + 128 // steep, but keeps smooth letter edges
        data[i] = data[i + 1] = data[i + 2] = v
      }
    }
  }
}
