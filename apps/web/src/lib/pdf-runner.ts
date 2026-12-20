import * as Comlink from 'comlink'
import type { Output } from '@quire/pdf-client/types'

type WorkerApi = {
  run(
    toolId: string,
    files: { name: string; bytes: ArrayBuffer }[],
    options: Record<string, unknown>,
    progress: (pct: number, stage: string) => void,
  ): Promise<Output[]>
}

let api: Comlink.Remote<WorkerApi> | null = null

function getApi() {
  if (!api) {
    const worker = new Worker(new URL('../workers/pdf.worker.ts', import.meta.url), { type: 'module' })
    api = Comlink.wrap<WorkerApi>(worker)
  }
  return api
}

export async function runClientTool(
  toolId: string,
  files: File[],
  options: Record<string, unknown>,
  onProgress: (pct: number, stage: string) => void,
): Promise<Output[]> {
  const payload = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: await f.arrayBuffer() })))
  return getApi().run(
    toolId,
    Comlink.transfer(payload, payload.map((p) => p.bytes)),
    options,
    Comlink.proxy(onProgress),
  )
}
