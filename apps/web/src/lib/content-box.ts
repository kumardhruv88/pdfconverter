/** Non-white area of an RGBA bitmap plus a small margin, as fractions. Null when the page is blank. */
export function findContent(rgba: ArrayLike<number>, width: number, height: number, pad = 0.01) {
  let left = width, top = height, right = -1, bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (rgba[i]! > 245 && rgba[i + 1]! > 245 && rgba[i + 2]! > 245) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  if (right < 0) return null
  const x = Math.max(0, left / width - pad)
  const y = Math.max(0, top / height - pad)
  return { x, y, w: Math.min(1, (right + 1) / width + pad) - x, h: Math.min(1, (bottom + 1) / height + pad) - y }
}
