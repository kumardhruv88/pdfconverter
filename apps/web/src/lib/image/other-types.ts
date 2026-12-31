import { JobError } from '../jobs'

/** Pictures that browsers can't open by themselves. Each reader is only loaded when such a file comes along. */
type Raw = { width: number; height: number; data: Uint8ClampedArray }

type HeifImage = { get_width(): number; get_height(): number; display(target: Raw, done: (result: Raw | null) => void): void; free?(): void }
type Heif = { HeifDecoder: new () => { decode(bytes: Uint8Array): HeifImage[] } }

/** iPhone photos. The library is LGPL, so it stays a file of its own (scripts/pdfjs-assets.mjs) that can be replaced. */
export async function readHeic(bytes: Uint8Array): Promise<Raw> {
  const address = `${window.location.origin}/vision/libheif.mjs`
  const m = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ address)) as { default: Heif | (() => Heif | Promise<Heif>) }
  const heif = typeof m.default === 'function' && !('HeifDecoder' in m.default) ? await m.default() : (m.default as Heif)
  const image = new heif.HeifDecoder().decode(bytes)[0]
  if (!image) throw new JobError('IMAGE_UNREADABLE')
  const [width, height] = [image.get_width(), image.get_height()]
  const result = await new Promise<Raw | null>((done) => image.display({ width, height, data: new Uint8ClampedArray(width * height * 4) }, done))
  image.free?.()
  if (!result) throw new JobError('IMAGE_UNREADABLE')
  return { width, height, data: result.data }
}

/** The first page of a TIFF. */
export async function readTiff(bytes: ArrayBuffer): Promise<Raw> {
  const { default: UTIF } = await import('utif2')
  const pages = UTIF.decode(bytes)
  const page = pages.find((p) => p.t256) // t256: the page has a width, so it is a picture
  if (!page) throw new JobError('IMAGE_UNREADABLE')
  UTIF.decodeImage(bytes, page)
  return { width: page.width, height: page.height, data: new Uint8ClampedArray(UTIF.toRGBA8(page)) }
}

/** The finished picture that Photoshop stores next to its layers. */
export async function readPhotoshop(bytes: ArrayBuffer): Promise<Raw> {
  const { readPsd } = await import('ag-psd')
  const { width, height, imageData } = readPsd(bytes, { skipLayerImageData: true, skipThumbnail: true, useImageData: true })
  if (!imageData) throw new JobError('IMAGE_UNREADABLE')
  return { width, height, data: new Uint8ClampedArray(imageData.data) }
}
