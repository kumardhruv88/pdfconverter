'use client'

import { summarizeWithAi } from './ai'
import { JobError, runServerTool, type ServerOutput } from './jobs'
import { runClientTool } from './pdf-runner'
import { pdfToImages, readPages } from './pdfjs'
import type { Quad } from './page-quad'
import { cleanPage } from './photo'
import type { Look } from './scan-look'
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
  if (tool.multiFile === 'none' && files.length > 1) {
    // these tools take one file: run them once for each
    const out: ServerOutput[] = []
    for (const [i, f] of files.entries()) {
      out.push(...(await runTool(tool, [f], options, (pct, stage) => progress((i + pct) / files.length, stage))))
    }
    return out
  }
  if (tool.id === 'pdf-to-jpg' && options.mode !== 'extract') {
    return pdfToImages(files[0]!, options as { dpi?: number; format?: 'jpg' | 'png' }, progress)
  }
  if (tool.id === 'html-to-image') {
    // the server prints the page, this browser takes the pictures
    const { format, ...page } = options
    const [pdf] = await runServerTool('html-to-pdf', files, page, (pct, stage) => progress(pct * 0.7, stage), sourceUrl)
    return pdfToImages(toFile(pdf!), { format: format as 'jpg' | 'png' }, (pct, stage) => progress(0.7 + pct * 0.3, stage))
  }
  if (tool.category === 'images') return (await import('./image/run')).runImageTool(tool.id, files, options, progress)
  if (tool.id === 'summarize') return summary(files[0]!, options, progress)
  if (tool.id === 'scan-to-pdf') return scan(files, options, progress)
  if (tool.id === 'jpg-to-pdf') {
    const { usualType } = await import('./image/canvas')
    files = await Promise.all(files.map(usualType))
  }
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

/** Photos -> straightened, evened-out pages -> one PDF. */
async function scan(files: File[], options: Record<string, unknown>, progress: Progress): Promise<ServerOutput[]> {
  const corners = (options.corners ?? []) as (Quad | null)[]
  const pages: File[] = []
  for (const [i, f] of files.entries()) {
    progress((i / files.length) * 0.9, `Page ${i + 1} of ${files.length}`)
    await new Promise((r) => setTimeout(r)) // let the browser show the progress
    pages.push(new File([await cleanPage(f, corners[i] ?? null, options.look as Look)], `page-${i + 1}.jpg`, { type: 'image/jpeg' }))
  }
  const [out] = await runClientTool('jpg-to-pdf', pages, { pageSize: options.pageSize }, () => {})
  return [{ ...out!, name: 'scan.pdf' }]
}

export const toFile = (o: { name: string; bytes: Uint8Array; mime: string }) =>
  new File([o.bytes as BlobPart], o.name, { type: o.mime })
