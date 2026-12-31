import { JobError } from '../jobs'
import { gifWriter, kindOf, type Pixels } from './pixels'

export type Kind = ReturnType<typeof kindOf>
export const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' } as const

/** More than this and phones run out of memory. */
export const MAX_PIXELS = 100_000_000

export function newCanvas(width: number, height: number): HTMLCanvasElement {
  if (width * height > MAX_PIXELS) throw new JobError('IMAGE_TOO_LARGE')
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(width))
  c.height = Math.max(1, Math.round(height))
  return c
}
export function pen(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new JobError('IMAGE_TOO_LARGE')
  return ctx
}
export const pixelsOf = (c: HTMLCanvasElement): Pixels => pen(c).getImageData(0, 0, c.width, c.height)
export function fromPixels(p: Pixels): HTMLCanvasElement {
  const c = newCanvas(p.width, p.height)
  const image = pen(c).createImageData(p.width, p.height)
  image.data.set(p.data)
  pen(c).putImageData(image, 0, 0)
  return c
}
export const kindOfFile = async (file: Blob): Promise<Kind> => kindOf(new Uint8Array(await file.slice(0, 20_000).arrayBuffer()))

/** Scaled in steps of a half, because browsers skip pixels when they shrink a lot at once. */
export function scaled(source: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  let from = source
  while (from.width > w * 2 && from.height > h * 2) {
    const half = newCanvas(from.width / 2, from.height / 2)
    pen(half).drawImage(from, 0, 0, half.width, half.height)
    from = half
  }
  const out = newCanvas(w, h)
  const ctx = pen(out)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(from, 0, 0, out.width, out.height)
  return out
}

async function openSvg(file: Blob): Promise<HTMLCanvasElement> {
  // as a picture an SVG can neither run scripts nor load anything
  const url = URL.createObjectURL(new Blob([await file.arrayBuffer()], { type: MIME.svg }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const [w, h] = [img.naturalWidth || 1000, img.naturalHeight || 1000]
    const k = Math.max(1, 1000 / Math.max(w, h)) // small icons get a useful size
    const c = newCanvas(w * k, h * k)
    pen(c).drawImage(img, 0, 0, c.width, c.height)
    return c
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Any picture this browser can read, upright. Of an animation it takes the first frame. */
export async function openPicture(file: Blob, longest = Infinity): Promise<HTMLCanvasElement> {
  let c: HTMLCanvasElement
  try {
    if ((await kindOfFile(file)) === 'svg') c = await openSvg(file)
    else {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      c = newCanvas(bitmap.width, bitmap.height)
      pen(c).drawImage(bitmap, 0, 0)
      bitmap.close()
    }
  } catch (e) {
    throw e instanceof JobError ? e : new JobError('IMAGE_UNREADABLE')
  }
  const k = longest / Math.max(c.width, c.height)
  return k < 1 ? scaled(c, c.width * k, c.height * k) : c
}

export function onWhite(c: HTMLCanvasElement): HTMLCanvasElement {
  const out = newCanvas(c.width, c.height)
  const ctx = pen(out)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.drawImage(c, 0, 0)
  return out
}

/** The browser may answer with another type than asked for (Safari has no WebP): the result says which. */
export async function encode(c: HTMLCanvasElement, kind: 'jpg' | 'png' | 'webp', quality = 0.92): Promise<{ bytes: Uint8Array; kind: Kind }> {
  const source = kind === 'jpg' ? onWhite(c) : c
  const blob = await new Promise<Blob | null>((done) => source.toBlob(done, MIME[kind], quality))
  if (!blob) throw new JobError('IMAGE_TOO_LARGE')
  const bytes = new Uint8Array(await blob.arrayBuffer())
  return { bytes, kind: kindOf(bytes) }
}

type Decoder = {
  tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null }
  completed: Promise<void>
  decode(o: { frameIndex: number }): Promise<{ image: CanvasImageSource & { displayWidth: number; displayHeight: number; duration: number | null; close(): void } }>
  close(): void
}
type DecoderClass = new (o: { data: ArrayBuffer; type: string }) => Decoder

/** Changes every frame of a GIF. */
export async function mapGif(
  file: Blob,
  draw: (frame: HTMLCanvasElement) => HTMLCanvasElement,
  colours: number,
  progress: (part: number) => void,
): Promise<Uint8Array> {
  const Decoder = (globalThis as { ImageDecoder?: DecoderClass }).ImageDecoder
  if (!Decoder) throw new JobError('GIF_BROWSER')
  const decoder = new Decoder({ data: await file.arrayBuffer(), type: MIME.gif })
  try {
    await decoder.tracks.ready
    await decoder.completed
    const count = decoder.tracks.selectedTrack?.frameCount ?? 1
    const gif = gifWriter(colours)
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i })
      const frame = newCanvas(image.displayWidth, image.displayHeight)
      pen(frame).drawImage(image, 0, 0)
      const delay = (image.duration ?? 100_000) / 1000
      image.close()
      gif.add(pixelsOf(draw(frame)), delay)
      progress((i + 1) / count)
      await new Promise((r) => setTimeout(r)) // let the page show the progress
    }
    return gif.finish()
  } catch (e) {
    throw e instanceof JobError ? e : new JobError('IMAGE_UNREADABLE')
  } finally {
    decoder.close()
  }
}
