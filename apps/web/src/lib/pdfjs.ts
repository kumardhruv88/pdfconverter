'use client'

import type { Output } from '@quire/pdf-client/types'

type PdfJs = typeof import('pdfjs-dist')
let lib: Promise<PdfJs> | null = null

/** Lazy-load pdf.js with its own worker. Only tools that render pages pay for it. */
function pdfjs(): Promise<PdfJs> {
  lib ??= import('pdfjs-dist').then((m) => {
    m.GlobalWorkerOptions.workerPort = new Worker(new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url), {
      type: 'module',
    })
    return m
  })
  return lib
}

class RenderError extends Error {
  constructor(public code: string) {
    super(code)
  }
}

async function open(file: File) {
  const m = await pdfjs()
  const task = m.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  try {
    return { doc: await task.promise, close: () => task.destroy() }
  } catch (e) {
    void task.destroy()
    const name = (e as { name?: string }).name
    throw new RenderError(name === 'PasswordException' ? 'PDF_ENCRYPTED' : 'PDF_CORRUPT')
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new RenderError('ENGINE_FAILED'))), type, quality),
  )
}

/** Small page previews for the Organize grid (data URLs, 1 per page). */
export async function renderThumbnails(file: File, width = 140, onPage?: (i: number, url: string) => void): Promise<string[]> {
  const { doc, close } = await open(file)
  const urls: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: width / base.width })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    await page.render({ canvas, viewport }).promise
    const url = canvas.toDataURL('image/jpeg', 0.7)
    urls.push(url)
    onPage?.(i - 1, url)
    page.cleanup()
  }
  await close()
  return urls
}

/** PDF → JPG/PNG per page, fully in the browser. */
export async function pdfToImages(
  file: File,
  { dpi = 150, format = 'jpg' }: { dpi?: number; format?: 'jpg' | 'png' },
  progress: (pct: number, stage: string) => void,
): Promise<Output[]> {
  const { doc, close } = await open(file)
  const stem = file.name.replace(/\.[^.]+$/, '')
  const mime = format === 'png' ? 'image/png' : 'image/jpeg'
  const outputs: Output[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const viewport = page.getViewport({ scale: dpi / 72 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff' // JPEG has no transparency: paint a white page first
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, viewport, background: 'white' }).promise
    const blob = await canvasToBlob(canvas, mime, 0.9)
    outputs.push({ name: `${stem}_page-${String(i).padStart(3, '0')}.${format}`, bytes: new Uint8Array(await blob.arrayBuffer()), mime })
    canvas.width = canvas.height = 0 // release memory early on big documents
    page.cleanup()
    progress(i / doc.numPages, `Page ${i} of ${doc.numPages}`)
  }
  await close()
  return outputs
}
