import * as Comlink from 'comlink'
import { toBoundary } from './boundary'
import { clientTools } from './index'
import { readForm } from './tools/forms'
import { ToolError, type Output, type ProgressFn } from './types'
import { isLocked, unlockPdf } from './unlock'

type Input = { name: string; bytes: ArrayBuffer }

async function runTool(toolId: string, files: Input[], options: Record<string, unknown>, progress: ProgressFn): Promise<Output[]> {
  const tool = clientTools[toolId]
  if (!tool) throw new ToolError('UNKNOWN_TOOL', toolId)
  return tool.run(files, options, progress)
}

/** What the Web Worker exposes. */
export const pdfApi = {
  async run(toolId: string, files: Input[], options: Record<string, unknown>, progress: ProgressFn) {
    const outputs = await toBoundary(runTool(toolId, files, options, progress))
    return Comlink.transfer(outputs, outputs.map((o) => o.bytes.buffer as ArrayBuffer))
  },
  isLocked: (bytes: ArrayBuffer) => isLocked(bytes),
  readForm: (bytes: ArrayBuffer) => toBoundary(readForm(bytes)),
  async unlock(bytes: ArrayBuffer, password: string) {
    const out = await toBoundary(unlockPdf(bytes, password))
    return Comlink.transfer(out, [out.buffer as ArrayBuffer])
  },
}

export type PdfApi = typeof pdfApi
