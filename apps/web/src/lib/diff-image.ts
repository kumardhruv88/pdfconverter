export const DIFF_CELL = 10

/** Top-left corners of the squares where two pages differ. Ignores faint rendering noise. */
export function differentCells(a: Uint8ClampedArray, b: Uint8ClampedArray, width: number, height: number): [number, number][] {
  const out: [number, number][] = []
  for (let y = 0; y < height; y += DIFF_CELL) {
    for (let x = 0; x < width; x += DIFF_CELL) {
      let strong = 0
      for (let j = y; j < Math.min(height, y + DIFF_CELL); j++) {
        for (let i = x; i < Math.min(width, x + DIFF_CELL); i++) {
          const k = (j * width + i) * 4
          if (Math.abs(a[k]! - b[k]!) + Math.abs(a[k + 1]! - b[k + 1]!) + Math.abs(a[k + 2]! - b[k + 2]!) > 120) strong++
        }
      }
      if (strong >= 3) out.push([x, y])
    }
  }
  return out
}
