'use client'

import { JobError } from './jobs'
import { findPage, flatSize, flatten, type Quad } from './page-quad'
import { applyLook, type Look } from './scan-look'

/** Browser side of scanning: photo files in, straightened and cleaned pages out. */

export async function photoCanvas(file: Blob, longest: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new JobError('UNSUPPORTED_TYPE')
  })
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

const pixels = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height)

export async function toJpeg(canvas: HTMLCanvasElement, quality = 0.85): Promise<Blob> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality))
  if (!blob) throw new JobError('ENGINE_FAILED')
  return blob
}

export function detectPage(canvas: HTMLCanvasElement): Quad | null {
  const { data, width, height } = pixels(canvas)
  return findPage(data, width, height)
}

/** One photo -> one clean page. 2400 pixels is about 200 dpi on A4. */
export async function cleanPage(file: Blob, corners: Quad | null, look: Look): Promise<Blob> {
  const canvas = await photoCanvas(file, corners ? 3200 : 2400)
  let image = pixels(canvas)
  if (corners) {
    const [w, h] = flatSize(corners, image.width, image.height)
    const flat = flatten(image.data, image.width, image.height, corners, w, h)
    ;[canvas.width, canvas.height] = [w, h]
    image = canvas.getContext('2d')!.createImageData(w, h)
    image.data.set(flat)
  }
  applyLook(image.data, image.width, image.height, look)
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  const blob = await toJpeg(canvas)
  canvas.width = canvas.height = 0 // release memory early
  return blob
}
