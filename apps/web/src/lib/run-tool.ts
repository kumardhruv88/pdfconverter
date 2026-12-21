'use client'

import { runServerTool, type ServerOutput } from './jobs'
import { runClientTool } from './pdf-runner'
import { pdfToImages } from './pdfjs'
import { runsInBrowser, type ToolDef } from './tools'

/** Runs one tool where it belongs: in this browser or on the server. */
export async function runTool(
  tool: ToolDef,
  files: File[],
  options: Record<string, unknown>,
  progress: (pct: number, stage: string) => void,
  sourceUrl?: string,
): Promise<ServerOutput[]> {
  if (tool.id === 'pdf-to-jpg') {
    if (options.mode === 'extract') return runServerTool(tool.id, files, options, progress)
    const out: ServerOutput[] = []
    for (const f of files) out.push(...(await pdfToImages(f, options as { dpi?: number; format?: 'jpg' | 'png' }, progress)))
    return out
  }
  return runsInBrowser(tool)
    ? runClientTool(tool.id, files, options, progress)
    : runServerTool(tool.id, files, options, progress, sourceUrl)
}

export const toFile = (o: { name: string; bytes: Uint8Array; mime: string }) =>
  new File([o.bytes as BlobPart], o.name, { type: o.mime })
