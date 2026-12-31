import { JobError } from '../jobs'
import { gifFacts, readGif } from './gif-read'
import { readHeic, readPhotoshop, readTiff } from './other-types'
import { gifWriter, kindOf, type Pixels } from './pixels'

export type Kind = ReturnType<typeof kindOf>
export const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', heic: 'image/heic', tiff: 'image/tiff', psd: 'image/vnd.adobe.photoshop' } as const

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
    const kind = await kindOfFile(file)
    if (kind === 'svg') c = await openSvg(file)
    else if (kind === 'tiff') c = fromPixels(await readTiff(await file.arrayBuffer()))
    else if (kind === 'psd') c = fromPixels(await readPhotoshop(await file.arrayBuffer()))
    else {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch((e: unknown) => {
        if (kind !== 'heic') throw e // Safari opens these by itself
      })
      if (bitmap) {
        c = newCanvas(bitmap.width, bitmap.height)
        pen(c).drawImage(bitmap, 0, 0)
        bitmap.close()
      } else c = fromPixels(await readHeic(new Uint8Array(await file.arrayBuffer())))
    }
  } catch (e) {
    throw e instanceof JobError ? e : new JobError('IMAGE_UNREADABLE')
  }
  const k = longest / Math.max(c.width, c.height)
  return k < 1 ? scaled(c, c.width * k, c.height * k) : c
}

/** For tools that only know the usual types: everything else becomes a JPG. */
export async function usualType(file: File): Promise<File> {
  if (!['heic', 'tiff', 'psd'].includes(await kindOfFile(file))) return file
  const { bytes } = await encode(await openPicture(file), 'jpg')
  return new File([bytes as BlobPart], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: MIME.jpg })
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

/** Changes every frame of a GIF. */
export async function mapGif(
  file: Blob,
  draw: (frame: HTMLCanvasElement) => HTMLCanvasElement,
  colours: number,
  progress: (part: number) => void,
): Promise<Uint8Array> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    const { frames, width, height } = gifFacts(bytes)
    if (width * height > MAX_PIXELS / 4) throw new JobError('IMAGE_TOO_LARGE')
    const gif = gifWriter(colours)
    await readGif(bytes, async (frame, i) => {
      gif.add(pixelsOf(draw(fromPixels(frame))), frame.delay)
      progress((i + 1) / frames)
      await new Promise((r) => setTimeout(r)) // let the page show the progress
    })
    return gif.finish()
  } catch (e) {
    throw e instanceof JobError ? e : new JobError('IMAGE_UNREADABLE')
  }
}
