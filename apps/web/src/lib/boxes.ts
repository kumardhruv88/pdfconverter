export type Box = { x: number; y: number; w: number; h: number }

export const MIN_SIDE = 0.01
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Moves a box but keeps it on the page. */
export const moveBox = (b: Box, dx: number, dy: number): Box => ({
  ...b,
  x: clamp(b.x + dx, 0, Math.max(0, 1 - b.w)),
  y: clamp(b.y + dy, 0, Math.max(0, 1 - b.h)),
})

/** Drags the bottom-right corner. With `ratio` (w/h in page fractions) the shape is kept. */
export function resizeBox(b: Box, dw: number, dh: number, ratio?: number): Box {
  let w = clamp(b.w + dw, MIN_SIDE, 1 - b.x)
  let h = clamp(b.h + dh, MIN_SIDE, 1 - b.y)
  if (ratio) {
    h = w / ratio
    if (h > 1 - b.y) {
      h = 1 - b.y
      w = h * ratio
    }
  }
  return { ...b, w, h }
}

/** Box between two dragged points, in any direction. */
export function boxBetween(a: [number, number], b: [number, number]): Box {
  const [x1, x2] = [clamp(Math.min(a[0], b[0]), 0, 1), clamp(Math.max(a[0], b[0]), 0, 1)]
  const [y1, y2] = [clamp(Math.min(a[1], b[1]), 0, 1), clamp(Math.max(a[1], b[1]), 0, 1)]
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}
