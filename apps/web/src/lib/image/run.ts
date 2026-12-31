import { JobError, type ServerOutput } from '../jobs'
import { encode, fromPixels, kindOfFile, mapGif, MAX_PIXELS, MIME, newCanvas, openPicture, pen, pixelsOf, scaled, type Kind } from './canvas'
import { crop, hide, meme, photo, rotatePicture, watermark, type Area, type BlurOptions, type MarkOptions, type MemeOptions, type PhotoWork, type RotateOptions } from './paint'
import { enlarge, gifWriter, smallPng, smallSvg, targetSize, type ResizeOptions } from './pixels'
import { cutOut, type Mask } from './vision'

type Canvas = HTMLCanvasElement
type Options = Record<string, unknown>
type Progress = (pct: number, stage: string) => void
type Made = { bytes: Uint8Array; kind: Kind; note?: string }

const SUFFIX: Record<string, string> = {
  'compress-image': 'compressed', 'resize-image': 'resized', 'crop-image': 'cropped', 'edit-image': 'edited', 'upscale-image': 'large',
  'remove-background': 'cutout', 'watermark-image': 'watermarked', meme: 'meme', 'rotate-image': 'rotated', 'blur-faces': 'blurred',
}
/** How hard to compress: quality of photos, colours of PNG and GIF. */
const LEVELS = { extreme: { quality: 0.45, colours: 96 }, recommended: { quality: 0.7, colours: 256 }, low: { quality: 0.85, colours: 256 } }
const KEPT = 'Already small. Kept as it was.'

/** Tools that draw on a picture and give back the same type. Also used for the preview. */
export const PAINT: Record<string, (c: Canvas, o: Options) => Canvas> = {
  'crop-image': (c, o) => crop(c, o.box as Area),
  'rotate-image': (c, o) => rotatePicture(c, o as RotateOptions),
  'watermark-image': (c, o) => watermark(c, o as MarkOptions),
  meme: (c, o) => meme(c, o as MemeOptions),
  'blur-faces': (c, o) => hide(c, o as BlurOptions),
  'edit-image': (c, o) => photo(c, o as PhotoWork),
}

/** Says what is missing before any work starts, and opens the logo of a watermark. */
export async function readyOptions(id: string, o: Options): Promise<Options> {
  if (id === 'meme' && !String(o.top ?? '').trim() && !String(o.bottom ?? '').trim()) throw new JobError('NO_CAPTION')
  if (id === 'watermark-image' && !o.logo && !String(o.text ?? '').trim()) throw new JobError('NO_WATERMARK')
  if (id === 'blur-faces' && !(o.boxes as Area[] | undefined)?.length) throw new JobError('NOTHING_TO_BLUR')
  if (id === 'remove-background' && !o.mask) throw new JobError('NOTHING_TAPPED')
  return o.logo ? { ...o, logo: await openPicture(o.logo as File, 2000) } : o
}

/** The type a changed picture is saved as. */
const still = (kind: Kind) => (kind === 'jpg' || kind === 'webp' ? kind : kind === 'heic' ? 'jpg' : 'png')
/** Types that no browser can write: their result always has another type. */
const READ_ONLY: Kind[] = ['heic', 'tiff', 'psd', 'other']

async function compress(file: File, kind: Kind, o: Options, progress: (p: number) => void): Promise<Made> {
  const { quality, colours } = LEVELS[(o.level as keyof typeof LEVELS) ?? 'recommended']
  let made: Made
  if (kind === 'svg') made = { bytes: new TextEncoder().encode(smallSvg(await file.text())), kind }
  else if (kind === 'gif') made = { bytes: await mapGif(file, (c) => c, colours, progress), kind }
  else {
    const c = await openPicture(file)
    const to = still(kind)
    if (to !== 'png') made = await encode(c, to, quality)
    else made = o.level === 'low' ? await encode(c, 'png') : { bytes: smallPng(pixelsOf(c), colours), kind: 'png' }
  }
  if (made.bytes.length < file.size && (made.kind === kind || READ_ONLY.includes(kind))) return made
  return { bytes: new Uint8Array(await file.arrayBuffer()), kind, note: KEPT }
}

async function resizeSvg(file: File, o: Options): Promise<Made> {
  const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml')
  const svg = doc.documentElement
  if (svg.nodeName !== 'svg') throw new JobError('IMAGE_UNREADABLE')
  const box = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const size = (name: string, i: number) => {
    const v = svg.getAttribute(name)
    return v && !v.endsWith('%') && parseFloat(v) > 0 ? parseFloat(v) : (box?.[i] ?? 300)
  }
  const [w, h] = [size('width', 2), size('height', 3)]
  const [W, H] = targetSize(w, h, { ...(o as ResizeOptions), enlarge: true }) // drawings stay sharp at any size
  if (!box) svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
  if (o.stretch) svg.setAttribute('preserveAspectRatio', 'none')
  svg.setAttribute('width', String(W))
  svg.setAttribute('height', String(H))
  return { bytes: new TextEncoder().encode(new XMLSerializer().serializeToString(doc)), kind: 'svg' }
}

async function one(id: string, file: File, o: Options, progress: (p: number) => void): Promise<Made> {
  const kind = await kindOfFile(file)
  if (id === 'compress-image') return compress(file, kind, o, progress)
  if (id === 'resize-image' && kind === 'svg') return resizeSvg(file, o)
  const draw: (c: Canvas) => Canvas = id === 'resize-image' ? (c) => scaled(c, ...targetSize(c.width, c.height, o as ResizeOptions)) : (c) => PAINT[id]!(c, o)
  if ((id === 'resize-image' || PAINT[id]) && kind === 'gif') return { bytes: await mapGif(file, draw, 256, progress), kind }

  const c = await openPicture(file)
  if (id === 'image-to-jpg') return encode(c, 'jpg', Number(o.quality ?? 90) / 100)
  if (id === 'remove-background') {
    const color = o.background === 'white' ? '#ffffff' : o.background === 'colour' ? String(o.color ?? '#ffffff') : undefined
    return encode(cutOut(c, o.mask as Mask, color), 'png')
  }
  if (id === 'upscale-image') {
    const k = Number(o.times ?? 2)
    if (c.width * c.height * k * k > MAX_PIXELS / 2) throw new JobError('IMAGE_TOO_LARGE')
    const big = await enlarge(pixelsOf(c), k, o.sharpen === false ? 0 : 0.6, async (p) => {
      progress(p)
      await new Promise((r) => setTimeout(r))
    })
    return encode(fromPixels(big), still(kind))
  }
  return encode(draw(c), still(kind))
}

/** Several pictures -> one animation, all shown at the size of the first. */
async function animation(files: File[], seconds: number, progress: Progress): Promise<ServerOutput[]> {
  const gif = gifWriter()
  let size: [number, number] | null = null
  for (const [i, f] of files.entries()) {
    const c = await openPicture(f, 1200)
    size ??= [c.width, c.height]
    const k = Math.min(size[0] / c.width, size[1] / c.height)
    const frame = newCanvas(...size)
    const ctx = pen(frame)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, ...size)
    const [w, h] = [c.width * k, c.height * k]
    ctx.drawImage(c, (size[0] - w) / 2, (size[1] - h) / 2, w, h)
    gif.add(pixelsOf(frame), seconds * 1000)
    progress((i + 1) / files.length, 'Working')
    await new Promise((r) => setTimeout(r))
  }
  return [{ name: 'animation.gif', mime: MIME.gif, bytes: gif.finish() }]
}

export async function runImageTool(id: string, files: File[], options: Options, progress: Progress): Promise<ServerOutput[]> {
  const o = await readyOptions(id, options)
  if (id === 'jpg-to-image' && o.format === 'animated-gif') return animation(files, Number(o.seconds ?? 0.5), progress)
  const out: ServerOutput[] = []
  const used = new Set<string>()
  for (const [i, f] of files.entries()) {
    const step = (p: number) => progress((i + p) / files.length, 'Working')
    step(0)
    await new Promise((r) => setTimeout(r))
    let made: Made
    if (id === 'jpg-to-image') {
      const c = await openPicture(f)
      if (o.format === 'gif') {
        const gif = gifWriter()
        gif.add(pixelsOf(c))
        made = { bytes: gif.finish(), kind: 'gif' }
      } else made = await encode(c, o.format === 'webp' ? 'webp' : 'png')
      if (made.kind !== (o.format ?? 'png')) throw new JobError('WEBP_BROWSER')
    } else made = await one(id, f, o, step)
    // `other` is a picture kept as it was: it keeps its name and type too
    const ext = made.kind === 'other' ? (f.name.split('.').pop() ?? 'img') : made.kind
    const stem = `${f.name.replace(/\.[^.]+$/, '')}${SUFFIX[id] ? `_${SUFFIX[id]}` : ''}`
    let name = `${stem}.${ext}`
    for (let n = 2; used.has(name); n++) name = `${stem}_${n}.${ext}`
    used.add(name)
    out.push({ name, bytes: made.bytes, mime: made.kind === 'other' ? f.type : MIME[made.kind], note: made.note })
    step(1)
  }
  return out
}
