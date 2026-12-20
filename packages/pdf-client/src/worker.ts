/// <reference lib="webworker" />
import * as Comlink from 'comlink'
import { clientTools } from './index'
import { ToolError, type ProgressFn } from './types'

const api = {
  async run(toolId: string, files: { name: string; bytes: ArrayBuffer }[], options: Record<string, unknown>, progress: ProgressFn) {
    const tool = clientTools[toolId]
    if (!tool) throw new ToolError('UNKNOWN_TOOL', toolId)
    const outputs = await tool.run(files, options, progress)
    return Comlink.transfer(outputs, outputs.map((o) => o.bytes.buffer as ArrayBuffer))
  },
}

export type PdfWorkerApi = typeof api
Comlink.expose(api)
