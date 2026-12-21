import * as Comlink from 'comlink'
import { fromWorker, type PdfApi } from '@quire/pdf-client/boundary'
import type { FormInfo } from '@quire/pdf-client/forms'
import type { Output } from '@quire/pdf-client/types'

let api: Comlink.Remote<PdfApi> | null = null

function getApi() {
  if (!api) {
    const worker = new Worker(new URL('../workers/pdf.worker.ts', import.meta.url), { type: 'module' })
    api = Comlink.wrap<PdfApi>(worker)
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
  return fromWorker(
    getApi().run(
      toolId,
      Comlink.transfer(payload, payload.map((p) => p.bytes)),
      options,
      Comlink.proxy(onProgress),
    ),
  )
}

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

/** Which of these files need a password? Checked on this device. */
export async function findLocked(files: File[]): Promise<File[]> {
  const locked: File[] = []
  for (const f of files.filter(isPdf)) {
    const bytes = await f.arrayBuffer()
    if (await fromWorker(getApi().isLocked(Comlink.transfer(bytes, [bytes])))) locked.push(f)
  }
  return locked
}

/** Unlocked copy with the same name. The password goes to our Web Worker and nowhere else. */
export async function unlockFile(file: File, password: string): Promise<File> {
  const bytes = await file.arrayBuffer()
  const out = await fromWorker(getApi().unlock(Comlink.transfer(bytes, [bytes]), password))
  return new File([out as BlobPart], file.name, { type: 'application/pdf' })
}

/** The fillable fields of a PDF form. */
export async function readForm(file: File): Promise<FormInfo> {
  const bytes = await file.arrayBuffer()
  return fromWorker(getApi().readForm(Comlink.transfer(bytes, [bytes])))
}
