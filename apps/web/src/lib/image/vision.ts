import type { FaceDetector, InteractiveSegmenter } from '@mediapipe/tasks-vision'
import { newCanvas, pen, scaled } from './canvas'
import type { Area } from './paint'

/**
 * Two small models that run in the browser. The library and the models come from this site
 * (scripts/pdfjs-assets.mjs, public/vision), so no picture and no usage data goes anywhere.
 */
const files = () => `${window.location.origin}/vision`
const load = async () => {
  const m = await import('@mediapipe/tasks-vision')
  return { m, wasm: await m.FilesetResolver.forVisionTasks(`${files()}/wasm`) }
}
/** Tries again next time when loading failed, for example without a connection. */
function once<T>(make: () => Promise<T>) {
  let made: Promise<T> | null = null
  return () => (made ??= make().catch((e) => {
    made = null
    throw e
  }))
}

const detector = once<FaceDetector>(async () => {
  const { m, wasm } = await load()
  return m.FaceDetector.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: `${files()}/models/blaze_face_short_range.tflite`, delegate: 'CPU' },
    runningMode: 'IMAGE',
    minDetectionConfidence: 0.35, // a box too many is easier to remove than a face to miss
  })
})
const segmenter = once<InteractiveSegmenter>(async () => {
  const { m, wasm } = await load()
  return m.InteractiveSegmenter.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: `${files()}/models/magic_touch.tflite`, delegate: 'CPU' },
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  })
})

const overlap = (a: Area, b: Area) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0
}

/** Boxes that mean the same face become one. */
export function distinct(boxes: Area[]): Area[] {
  const kept: Area[] = []
  for (const b of [...boxes].sort((p, q) => q.w * q.h - p.w * p.h)) if (!kept.some((k) => overlap(k, b) > 0.4)) kept.push(b)
  return kept
}

/** The model sees a small copy, so faces in a group are tiny to it: look at overlapping parts as well. */
export function tiles(w: number, h: number): Area[] {
  const all: Area[] = [{ x: 0, y: 0, w: 1, h: 1 }]
  if (Math.max(w, h) < 700) return all
  for (const n of [2, 3]) {
    const side = 1.3 / n
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) all.push({ x: (i * (1 - side)) / (n - 1), y: (j * (1 - side)) / (n - 1), w: side, h: side })
  }
  return all
}

/** Every face it finds, with some room for hair and chin. */
export async function findFaces(c: HTMLCanvasElement): Promise<Area[]> {
  const model = await detector()
  const found: Area[] = []
  for (const t of tiles(c.width, c.height)) {
    const part = newCanvas(t.w * c.width, t.h * c.height)
    pen(part).drawImage(c, -t.x * c.width, -t.y * c.height)
    for (const { boundingBox: b } of model.detect(part).detections) {
      if (!b) continue
      const [w, h] = [(b.width * 1.3) / c.width, (b.height * 1.55) / c.height]
      const x = t.x + (b.originX + b.width / 2) / c.width - w / 2
      const y = t.y + (b.originY + b.height * 0.42) / c.height - h / 2
      const [left, top] = [Math.max(0, x), Math.max(0, y)]
      found.push({ x: left, y: top, w: Math.min(1, x + w) - left, h: Math.min(1, y + h) - top })
    }
    await new Promise((r) => setTimeout(r))
  }
  return distinct(found)
}

export type Mask = { data: Float32Array; width: number; height: number }

/** The object at a point (fractions of the picture). 1 = belongs to it. */
export async function objectAt(c: HTMLCanvasElement, x: number, y: number): Promise<Mask> {
  const model = await segmenter()
  const k = Math.min(1, 1024 / Math.max(c.width, c.height))
  const small = k < 1 ? scaled(c, c.width * k, c.height * k) : c
  const result = model.segment(small, { keypoint: { x, y } })
  const mask = result.confidenceMasks![0]!
  const { width, height } = mask
  const data = new Float32Array(mask.getAsFloat32Array())
  result.close()
  // whichever side the tapped point is on is the object
  const at = Math.min(height - 1, Math.floor(y * height)) * width + Math.min(width - 1, Math.floor(x * width))
  if (data[at]! < 0.5) for (let i = 0; i < data.length; i++) data[i] = 1 - data[i]!
  return { data, width, height }
}

/** Adds an object to what is kept, or takes it away. */
export function combine(old: Mask | null, next: Mask, keep: boolean): Mask {
  const { width, height } = next
  const data = new Float32Array(next.data.length)
  for (let i = 0; i < data.length; i++) {
    const before = old ? old.data[i]! : keep ? 0 : 1
    data[i] = keep ? Math.max(before, next.data[i]!) : Math.min(before, 1 - next.data[i]!)
  }
  return { data, width, height }
}

/** The picture with everything outside the mask clear, or in one colour. */
export function cutOut(c: HTMLCanvasElement, mask: Mask, background?: string): HTMLCanvasElement {
  const m = newCanvas(mask.width, mask.height)
  const image = pen(m).createImageData(mask.width, mask.height)
  // a steeper curve around the middle: clean edges that are still soft
  mask.data.forEach((v, i) => (image.data[i * 4 + 3] = Math.min(1, Math.max(0, (v - 0.3) / 0.4)) * 255))
  pen(m).putImageData(image, 0, 0)
  const out = newCanvas(c.width, c.height)
  const ctx = pen(out)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(m, 0, 0, out.width, out.height)
  ctx.globalCompositeOperation = 'source-in'
  ctx.drawImage(c, 0, 0)
  if (background) {
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = background
    ctx.fillRect(0, 0, out.width, out.height)
  }
  return out
}
