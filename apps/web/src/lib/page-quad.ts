/** Finds a sheet of paper in a photo and straightens it. Pure pixel code. */

export type Point = [number, number]
/** Corners as fractions of the photo: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point]

export const WHOLE: Quad = [[0, 0], [1, 0], [1, 1], [0, 1]]

/** Corners of the biggest bright area, or null when the photo doesn't clearly show a sheet. Use a small image. */
export function findPage(data: Uint8ClampedArray, width: number, height: number): Quad | null {
  const n = width * height
  const gray = new Float32Array(n)
  for (let i = 0; i < n; i++) gray[i] = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!
  const bright = closeGaps(aboveOtsu(gray), width, height)

  // biggest connected bright area
  const seen = new Uint8Array(n)
  const stack = new Int32Array(n)
  let best: { size: number; corners: Point[] } = { size: 0, corners: [] }
  for (let s = 0; s < n; s++) {
    if (!bright[s] || seen[s]) continue
    let top = 0
    let size = 0
    stack[top++] = s
    seen[s] = 1
    // the corners are the outermost points along the two diagonals
    const ext = [Infinity, -Infinity, -Infinity, Infinity]
    const corners: Point[] = [[0, 0], [0, 0], [0, 0], [0, 0]]
    while (top) {
      const i = stack[--top]!
      size++
      const x = i % width
      const y = (i - x) / width
      if (x + y < ext[0]!) [ext[0], corners[0]] = [x + y, [x, y]]
      if (x - y > ext[1]!) [ext[1], corners[1]] = [x - y, [x, y]]
      if (x + y > ext[2]!) [ext[2], corners[2]] = [x + y, [x, y]]
      if (x - y < ext[3]!) [ext[3], corners[3]] = [x - y, [x, y]]
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < width - 1], [i - width, y > 0], [i + width, y < height - 1]] as const) {
        if (ok && bright[j] && !seen[j]) {
          seen[j] = 1
          stack[top++] = j
        }
      }
    }
    if (size > best.size) best = { size, corners }
  }

  const quad = best.corners.map(([x, y]) => [x / (width - 1), y / (height - 1)]) as unknown as Quad
  const share = best.size ? area(quad) : 0
  // too small, already the whole photo, or not a four-sided shape: leave it to the person
  if (share < 0.2 || share > 0.97 || !isConvex(quad) || Math.abs(best.size / n / share - 1) > 0.15) return null
  return quad
}

function aboveOtsu(gray: Float32Array): Uint8Array {
  const hist = new Float64Array(256)
  for (const g of gray) hist[Math.min(255, Math.round(g))]!++
  const total = gray.length
  const sum = hist.reduce((s, c, v) => s + c * v, 0)
  let [below, belowSum, best, threshold] = [0, 0, -1, 128]
  for (let v = 0; v < 256; v++) {
    below += hist[v]!
    belowSum += v * hist[v]!
    if (!below || below === total) continue
    const gap = belowSum / below - (sum - belowSum) / (total - below)
    const between = below * (total - below) * gap * gap
    if (between > best) [best, threshold] = [between, v]
  }
  return Uint8Array.from(gray, (g) => (g > threshold ? 1 : 0))
}

/** Dilate, then erode: fills letters, so a line of text can't cut the sheet in two. */
function closeGaps(mask: Uint8Array, width: number, height: number): Uint8Array {
  const r = Math.max(1, Math.round(Math.max(width, height) / 120))
  const pass = (src: Uint8Array, want: number) => {
    const spread = (from: Uint8Array, step: number, length: number, start: (k: number) => number, count: number) => {
      const out = from.slice()
      for (let k = 0; k < count; k++) {
        let last = -Infinity
        const base = start(k)
        for (let i = 0; i < length; i++) {
          if (from[base + i * step] === want) last = i
          if (i - last <= r) out[base + i * step] = want
        }
        last = Infinity
        for (let i = length - 1; i >= 0; i--) {
          if (from[base + i * step] === want) last = i
          if (last - i <= r) out[base + i * step] = want
        }
      }
      return out
    }
    const rows = spread(src, 1, width, (k) => k * width, height)
    return spread(rows, width, height, (k) => k, width)
  }
  return pass(pass(mask, 1), 0)
}

function area(q: Quad): number {
  let s = 0
  for (let i = 0; i < 4; i++) s += q[i]![0] * q[(i + 1) % 4]![1] - q[(i + 1) % 4]![0] * q[i]![1]
  return Math.abs(s) / 2
}

export function isConvex(q: Quad): boolean {
  const turns = q.map((p, i) => {
    const [a, b] = [q[(i + 1) % 4]!, q[(i + 2) % 4]!]
    return (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0])
  })
  return turns.every((t) => t > 1e-4)
}

/** Size of the straightened page in pixels: the longer of each pair of opposite sides. */
export function flatSize(q: Quad, width: number, height: number, max = 2400): [number, number] {
  const side = (a: Point, b: Point) => Math.hypot((a[0] - b[0]) * width, (a[1] - b[1]) * height)
  const w = Math.max(side(q[0], q[1]), side(q[3], q[2]))
  const h = Math.max(side(q[0], q[3]), side(q[1], q[2]))
  const k = Math.min(1, max / Math.max(w, h))
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

/** Coefficients that map the unit square onto the four corners (projective transform). */
export function unitToQuad([p0, p1, p2, p3]: Quad): (u: number, v: number) => Point {
  const [dx1, dy1] = [p1[0] - p2[0], p1[1] - p2[1]]
  const [dx2, dy2] = [p3[0] - p2[0], p3[1] - p2[1]]
  const [sx, sy] = [p0[0] - p1[0] + p2[0] - p3[0], p0[1] - p1[1] + p2[1] - p3[1]]
  const det = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / det
  const h = (dx1 * sy - sx * dy1) / det
  const [a, b] = [p1[0] - p0[0] + g * p1[0], p3[0] - p0[0] + h * p3[0]]
  const [d, e] = [p1[1] - p0[1] + g * p1[1], p3[1] - p0[1] + h * p3[1]]
  return (u, v) => {
    const w = g * u + h * v + 1
    return [(a * u + b * v + p0[0]) / w, (d * u + e * v + p0[1]) / w]
  }
}

/** Cuts the quad out of the photo and makes it a rectangle. */
export function flatten(data: Uint8ClampedArray, width: number, height: number, quad: Quad, outW: number, outH: number): Uint8ClampedArray {
  const map = unitToQuad(quad)
  const out = new Uint8ClampedArray(outW * outH * 4)
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const [px, py] = map((x + 0.5) / outW, (y + 0.5) / outH)
      const sx = Math.min(width - 1.001, Math.max(0, px * width - 0.5))
      const sy = Math.min(height - 1.001, Math.max(0, py * height - 0.5))
      const [x0, y0] = [Math.floor(sx), Math.floor(sy)]
      const [fx, fy] = [sx - x0, sy - y0]
      const i = (y0 * width + x0) * 4
      const o = (y * outW + x) * 4
      for (let c = 0; c < 3; c++) {
        const upper = data[i + c]! * (1 - fx) + data[i + 4 + c]! * fx
        const lower = data[i + width * 4 + c]! * (1 - fx) + data[i + width * 4 + 4 + c]! * fx
        out[o + c] = upper * (1 - fy) + lower * fy
      }
      out[o + 3] = 255
    }
  }
  return out
}
