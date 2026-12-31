'use client'

import type { Output } from '@quire/pdf-client/types'
import { findContent } from './content-box'
import { detectFields, labelFor, type Spot } from './detect-fields'
import { DIFF_CELL, differentCells } from './diff-image'
import type { Facts } from './inspect'
import { waitingFor, type SignRequest } from '@quire/pdf-client/sign-request'
import { joinItems, type TextItem } from './page-text'
import { requestFromInfo } from './sign-places'

type PdfJs = typeof import('pdfjs-dist')
let lib: Promise<{ m: PdfJs; worker: InstanceType<PdfJs['PDFWorker']> }> | null = null

/** Lazy-load pdf.js with its own worker. Only tools that render pages pay for it. */
function pdfjs() {
  lib ??= import('pdfjs-dist').then((m) => {
    const port = new Worker(new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url), { type: 'module' })
    // (its types only allow null here)
    // one worker of our own for all documents: a shared default one is shut down as soon as any document closes
    return { m, worker: new m.PDFWorker({ port: port as unknown as null }) }
  })
  return lib
}

class RenderError extends Error {
  constructor(public code: string) {
    super(code)
  }
}

async function open(file: File) {
  const { m, worker } = await pdfjs()
  const assets = `${window.location.origin}/pdfjs` // see scripts/pdfjs-assets.mjs
  const task = m.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    worker,
    wasmUrl: `${assets}/wasm/`,
    cMapUrl: `${assets}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assets}/standard_fonts/`,
    iccUrl: `${assets}/iccs/`,
  })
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

/** Small page previews for the Organize grid (data URLs). The page count comes first: the grid must be complete at once. */
export async function renderThumbnails(
  file: File,
  width: number,
  on: { count: (pages: number) => void; page: (i: number, url: string) => void; stopped: () => boolean },
): Promise<void> {
  const { doc, close } = await open(file)
  try {
    if (!on.stopped()) on.count(doc.numPages)
    for (let i = 1; i <= doc.numPages && !on.stopped(); i++) {
      const page = await doc.getPage(i)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: width / base.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, viewport }).promise
      if (!on.stopped()) on.page(i - 1, canvas.toDataURL('image/jpeg', 0.7))
      page.cleanup()
    }
  } finally {
    await close()
  }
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
  try {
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
    return outputs
  } finally {
    await close()
  }
}

export type Preview = {
  pages: number
  /** Paints a page at the given CSS width and returns its displayed size in points. */
  render(page: number, canvas: HTMLCanvasElement, cssWidth: number): Promise<{ width: number; height: number }>
  /** Bounding box of everything that isn't white, as fractions of the page. Null for a blank page. */
  contentBox(page: number): Promise<{ x: number; y: number; w: number; h: number } | null>
  close(): Promise<void>
}

/** Keeps a document open so an editor can flip through its pages. */
export async function openPreview(file: File): Promise<Preview> {
  const { doc, close } = await open(file)
  const paint = async (n: number, canvas: HTMLCanvasElement, pixelWidth: number) => {
    const page = await doc.getPage(n)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: pixelWidth / base.width })
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    await page.render({ canvas, viewport, background: 'white' }).promise
    page.cleanup()
    return { width: base.width, height: base.height }
  }
  return {
    pages: doc.numPages,
    render: (n, canvas, cssWidth) => paint(n, canvas, Math.min(2400, cssWidth * (window.devicePixelRatio || 1))),
    async contentBox(n) {
      const canvas = document.createElement('canvas')
      await paint(n, canvas, 600)
      const { width, height } = canvas
      return findContent(canvas.getContext('2d')!.getImageData(0, 0, width, height).data, width, height)
    },
    close: async () => void (await close()),
  }
}

type Doc = Awaited<ReturnType<typeof open>>['doc']

async function pageText(doc: Doc, n: number): Promise<string> {
  const page = await doc.getPage(n)
  const { items } = await page.getTextContent()
  page.cleanup()
  return joinItems(items as TextItem[])
}

/** The text of every page, read on this device. A scanned page gives an empty string. */
export async function readPages(file: File, onPage?: (done: number, total: number) => void): Promise<string[]> {
  const { doc, close } = await open(file)
  try {
    const pages: string[] = []
    for (let i = 1; i <= doc.numPages; i++) {
      pages.push(await pageText(doc, i))
      onPage?.(i, doc.numPages)
    }
    return pages
  } finally {
    await close()
  }
}

async function requestIn(doc: Doc): Promise<SignRequest | null> {
  const { info } = await doc.getMetadata()
  const request = requestFromInfo(info)
  return request && request.places.every((p) => p.page <= doc.numPages) ? request : null
}

/** The request for signatures inside a file, or null. A file that can't be opened has none. */
export async function readSignRequest(file: File): Promise<SignRequest | null> {
  try {
    const { doc, close } = await open(file)
    try {
      return await requestIn(doc)
    } finally {
      await close()
    }
  } catch {
    return null
  }
}

/** Quick facts for the Smart Inbox. Looks at no more than 8 pages, spread over the document. */
export async function inspectPdf(file: File): Promise<Facts> {
  const facts: Facts = { pages: 0, textRatio: 1, encrypted: false, hasForms: false, sizeMb: file.size / 1_048_576 }
  let opened: Awaited<ReturnType<typeof open>>
  try {
    opened = await open(file)
  } catch (e) {
    const locked = (e as { code?: string }).code === 'PDF_ENCRYPTED'
    return { ...facts, encrypted: locked, damaged: !locked }
  }
  const { doc, close } = opened
  try {
    const step = Math.max(1, Math.ceil(doc.numPages / 8))
    let looked = 0
    let withText = 0
    for (let i = 1; i <= doc.numPages; i += step) {
      looked++
      if ((await pageText(doc, i)).length > 20) withText++
    }
    const fields = await doc.getFieldObjects().catch(() => null)
    const request = await requestIn(doc).catch(() => null)
    return {
      ...facts,
      toSign: Boolean(request && waitingFor(request).length),
      pages: doc.numPages,
      textRatio: looked ? withText / looked : 1,
      hasForms: Boolean(fields && Object.keys(fields).length),
    }
  } finally {
    await close()
  }
}

/** Renders the same page of two files and marks the spots that differ on the second one. */
export async function comparePages(a: File, b: File, page: number, width = 900) {
  const paint = async (file: File) => {
    const { doc, close } = await open(file)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = 1
    try {
      if (page <= doc.numPages) {
        const p = await doc.getPage(page)
        const viewport = p.getViewport({ scale: width / p.getViewport({ scale: 1 }).width })
        canvas.height = Math.ceil(viewport.height)
        await p.render({ canvas, viewport, background: 'white' }).promise
      }
      return canvas
    } finally {
      await close()
    }
  }
  const ca = await paint(a)
  const cb = await paint(b)
  const height = Math.max(ca.height, cb.height)
  const onWhite = (source: HTMLCanvasElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(source, 0, 0)
    return { canvas, ctx, data: ctx.getImageData(0, 0, width, height).data }
  }
  const [pa, pb] = [onWhite(ca), onWhite(cb)]
  const cells = differentCells(pa.data, pb.data, width, height)
  pb.ctx.fillStyle = 'rgba(220, 38, 38, 0.25)'
  for (const [x, y] of cells) pb.ctx.fillRect(x, y, DIFF_CELL, DIFF_CELL)
  return { a: pa.canvas, b: pb.canvas, changed: cells.length }
}

export type FoundField = Spot & { page: number; name: string }

/** Looks for places to write on every page, on this device, and names them after the text beside them. */
export async function findFormFields(file: File, onPage?: (done: number, total: number) => void): Promise<FoundField[]> {
  const { doc, close } = await open(file)
  const found: FoundField[] = []
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const viewport = page.getViewport({ scale: 1400 / page.getViewport({ scale: 1 }).width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      // existing fields and comments are left out: only the printed page counts
      await page.render({ canvas, viewport, background: 'white', annotationMode: 0 }).promise
      const image = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      const { items } = await page.getTextContent()
      const words = (items as (TextItem & { width: number })[])
        .filter((it) => it.str.trim() && it.transform)
        .map((it) => {
          const [a, b, c, d, e, f] = it.transform as [number, number, number, number, number, number]
          const size = Math.hypot(c, d)
          const run = Math.hypot(a, b) || 1
          const [x1, y1] = viewport.convertToViewportPoint(e, f)
          const [x2, y2] = viewport.convertToViewportPoint(e + (a / run) * it.width + (c / size) * size, f + (b / run) * it.width + (d / size) * size)
          return {
            text: it.str,
            x: Math.min(x1!, x2!) / viewport.width,
            y: Math.min(y1!, y2!) / viewport.height,
            w: Math.abs(x2! - x1!) / viewport.width,
            h: Math.abs(y2! - y1!) / viewport.height,
          }
        })
      for (const spot of detectFields(image.data, canvas.width, canvas.height)) {
        found.push({ ...spot, page: n, name: labelFor(spot, words) })
      }
      canvas.width = canvas.height = 0
      page.cleanup()
      onPage?.(n, doc.numPages)
    }
    return found
  } finally {
    await close()
  }
}
