'use client'

import { summarizeWithAi } from './ai'
import { JobError, runServerTool, type ServerOutput } from './jobs'
import { runClientTool } from './pdf-runner'
import { pdfToImages, readPages } from './pdfjs'
import { applyLook, type Look } from './scan-look'
import { keySentences, toMarkdown, type SummaryLength } from './summarize'
import { runsInBrowser, type ToolDef } from './tools'

type Progress = (pct: number, stage: string) => void

/** Runs one tool where it belongs: in this browser or on the server. */
export async function runTool(
  tool: ToolDef,
  files: File[],
  options: Record<string, unknown>,
  progress: Progress,
  sourceUrl?: string,
): Promise<ServerOutput[]> {
  const eachFile = async (run: (f: File) => Promise<ServerOutput[]>) => {
    const out: ServerOutput[] = []
    for (const f of files) out.push(...(await run(f)))
    return out
  }
  if (tool.id === 'pdf-to-jpg' && options.mode !== 'extract') {
    return eachFile((f) => pdfToImages(f, options as { dpi?: number; format?: 'jpg' | 'png' }, progress))
  }
  if (tool.id === 'summarize') return eachFile((f) => summary(f, options, progress))
  if (tool.id === 'scan-to-pdf') return scan(files, options, progress)
  return runsLocally(tool, options)
    ? runClientTool(tool.id, files, options, progress)
    : runServerTool(tool.id, files, options, progress, sourceUrl)
}

/** Does this run keep everything on the device? The privacy badge depends on it. */
export const runsLocally = (tool: ToolDef, options: Record<string, unknown>) =>
  runsInBrowser(tool) && !(tool.id === 'pdf-to-jpg' && options.mode === 'extract') && !options.useAi

async function summary(file: File, options: Record<string, unknown>, progress: Progress): Promise<ServerOutput[]> {
  const pages = await readPages(file, (i, n) => progress((i / n) * 0.6, `Reading page ${i} of ${n}`))
  if (!pages.some(Boolean)) throw new JobError('SCAN_NO_TEXT')
  let text: string
  if (options.useAi) {
    progress(0.6, 'Writing the summary')
    const { lines } = await summarizeWithAi(pages, String(options.length))
    text = `# Summary of ${file.name}\n\nWritten by an AI model from the document. Check important facts on the page given.\n\n${lines.map((l) => `- ${l}`).join('\n')}\n`
  } else {
    const lines = keySentences(pages, options.length as SummaryLength)
    if (!lines.length) throw new JobError('NOTHING_TO_SUMMARIZE')
    text = toMarkdown(file.name, lines)
  }
  return [{ name: `${file.name.replace(/\.[^.]+$/, '')}_summary.md`, mime: 'text/markdown', bytes: new TextEncoder().encode(text) }]
}

/** Photos -> evened-out pages -> one PDF. */
async function scan(files: File[], options: Record<string, unknown>, progress: Progress): Promise<ServerOutput[]> {
  const pages: File[] = []
  for (const [i, f] of files.entries()) {
    progress((i / files.length) * 0.9, `Page ${i + 1} of ${files.length}`)
    const bitmap = await createImageBitmap(f).catch(() => {
      throw new JobError('UNSUPPORTED_TYPE')
    })
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height)) // ~200 dpi on A4
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    applyLook(image.data, canvas.width, canvas.height, options.look as Look)
    ctx.putImageData(image, 0, 0)
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
    if (!blob) throw new JobError('ENGINE_FAILED')
    pages.push(new File([blob], `page-${i + 1}.jpg`, { type: 'image/jpeg' }))
    canvas.width = canvas.height = 0
  }
  const [out] = await runClientTool('jpg-to-pdf', pages, { pageSize: options.pageSize }, () => {})
  return [{ ...out!, name: 'scan.pdf' }]
}

export const toFile = (o: { name: string; bytes: Uint8Array; mime: string }) =>
  new File([o.bytes as BlobPart], o.name, { type: o.mime })
