/** Finds places to write on a flat form: lines, empty boxes, table cells and tick boxes. Works on pixels. */

export type FieldKind = 'text' | 'multiline' | 'checkbox'
/** Fractions of the page, from the top-left corner. */
export type Spot = { kind: FieldKind; x: number; y: number; w: number; h: number }

const LINE_FIELD = 0.026 // height of a writing line, as a fraction of the page width

export function detectFields(data: Uint8ClampedArray, width: number, height: number): Spot[] {
  const dark = new Uint8Array(width * height)
  for (let i = 0; i < dark.length; i++) {
    const k = i * 4
    dark[i] = 0.299 * data[k]! + 0.587 * data[k + 1]! + 0.114 * data[k + 2]! < 150 ? 1 : 0
  }
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < width && y < height ? dark[y * width + x]! : 0)
  const rowShare = (y: number, x1: number, x2: number) => {
    let n = 0
    for (let x = x1; x <= x2; x++) n += at(x, y)
    return n / (x2 - x1 + 1)
  }
  const colShare = (x: number, y1: number, y2: number) => {
    let n = 0
    for (let y = y1; y <= y2; y++) n += at(x, y) | at(x - 1, y) | at(x + 1, y)
    return n / (y2 - y1 + 1)
  }

  const spots: Spot[] = []
  const taken: { x1: number; y1: number; x2: number; y2: number }[] = []
  const add = (kind: FieldKind, x1: number, y1: number, x2: number, y2: number) => {
    if (taken.some((t) => x1 < t.x2 && x2 > t.x1 && y1 < t.y2 && y2 > t.y1)) return
    taken.push({ x1, y1, x2, y2 })
    spots.push({ kind, x: x1 / width, y: y1 / height, w: (x2 - x1) / width, h: (y2 - y1) / height })
  }

  // --- tick boxes: small squares with four straight sides and nothing inside
  const [minSide, maxSide] = [Math.round(width * 0.01), Math.round(width * 0.03)]
  for (let y = maxSide; y < height; y++) {
    for (let x = 1; x < width; x++) {
      if (!at(x, y) || at(x - 1, y) || at(x, y + 1)) continue
      let end = x
      while (at(end + 1, y)) end++
      const side = end - x
      if (side < minSide || side > maxSide) continue
      for (let s = side - 2; s <= side + 2; s++) {
        const top = y - s
        if (rowShare(top, x, end) < 0.9 && rowShare(top + 1, x, end) < 0.9) continue
        if (colShare(x, top, y) < 0.95 || colShare(end, top, y) < 0.95) continue
        const pad = Math.max(3, Math.round(side * 0.22))
        let inside = 0
        for (let j = top + pad; j <= y - pad; j++) for (let i = x + pad; i <= end - pad; i++) inside += at(i, j)
        if (!inside) add('checkbox', x, top, end, y)
        break
      }
    }
  }

  // --- writing lines and boxes: a long straight line with empty space right above it
  const minLine = Math.round(width * 0.06)
  const lineHeight = Math.round(width * LINE_FIELD)
  const inset = 3
  for (let y = lineHeight; y < height; y++) {
    let x = 0
    while (x < width) {
      if (!at(x, y)) {
        x++
        continue
      }
      let end = x
      for (let gap = 0; gap <= 2 && end + gap + 1 < width; ) {
        if (at(end + gap + 1, y)) {
          end += gap + 1
          gap = 0
        } else gap++
      }
      const [start, stop] = [x, end]
      x = end + 3
      if (stop - start < minLine || rowShare(y - 1, start, stop) > 0.9) continue // short, or not the top edge of the line
      let thick = 1
      while (thick < 8 && rowShare(y + thick, start, stop) > 0.9) thick++
      if (thick >= 8) continue // a filled bar

      // vertical lines cut it into cells
      const cuts = [start]
      for (let c = start + inset; c < stop - inset; c++) {
        if (colShare(c, y - Math.round(lineHeight * 0.55), y - 1) > 0.95) {
          if (c - cuts.at(-1)! > inset * 2) cuts.push(c)
          else cuts[cuts.length - 1] = c
        }
      }
      cuts.push(stop)
      for (let k = 0; k + 1 < cuts.length; k++) {
        const [x1, x2] = [cuts[k]! + inset, cuts[k + 1]! - inset]
        if (x2 - x1 < minLine * 0.6) continue
        let top = y - 2
        while (top > 0 && rowShare(top, x1, x2) === 0) top--
        const free = y - 1 - top
        if (free < lineHeight * 0.55) continue
        const closed = rowShare(top, x1, x2) > 0.9 && colShare(cuts[k]!, top, y) > 0.8 && colShare(cuts[k + 1]!, top, y) > 0.8
        if (closed) {
          if (free < height * 0.3) add(free > lineHeight * 2.2 ? 'multiline' : 'text', x1, top + 2, x2, y - 1)
        } else if (stop - start < width * 0.8) {
          // with sides hanging down, this is the top of a box or table: the space above it is not a field
          const below = y + thick
          if (colShare(start + 1, below, below + 8) > 0.95 || colShare(stop - 1, below, below + 8) > 0.95) continue
          add('text', x1, y - Math.min(free - 1, lineHeight), x2, y - 1) // wider ones are usually just dividers
        }
      }
    }
  }
  return spots.sort((a, b) => (Math.abs(a.y + a.h - b.y - b.h) < 0.008 ? a.x - b.x : a.y + a.h - b.y - b.h))
}

export type Word = { text: string; x: number; y: number; w: number; h: number }

/** The text that most likely names a field: left of it, right of a tick box, or just above. */
export function labelFor(spot: Spot, words: Word[]): string {
  const middle = (b: { y: number; h: number }) => b.y + b.h / 2
  const beside = words.filter((t) => Math.abs(middle(t) - middle(spot)) < Math.max(t.h, spot.h) * 0.75)
  const right = beside.filter((t) => t.x >= spot.x + spot.w * 0.8).sort((a, b) => a.x - b.x)[0]
  const left = beside.filter((t) => t.x + t.w <= spot.x + 0.02).sort((a, b) => b.x + b.w - a.x - a.w)[0]
  const above = words
    .filter((t) => t.y < spot.y && spot.y - t.y - t.h < 0.025 && t.x < spot.x + spot.w && t.x + t.w > spot.x)
    .sort((a, b) => b.y - a.y)[0]
  const near = (t?: Word, gap = 0.25) => (t && Math.max(spot.x - t.x - t.w, t.x - spot.x - spot.w) < gap ? t : undefined)
  const best = spot.kind === 'checkbox' ? (near(right, 0.05) ?? near(left, 0.05)) : (near(left) ?? above)
  return (best?.text ?? '').replace(/[_.…]{2,}/g, ' ').replace(/[:*\s]+$/, '').replace(/\s+/g, ' ').trim().slice(0, 60)
}
