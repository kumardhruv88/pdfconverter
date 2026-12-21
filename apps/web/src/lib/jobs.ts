'use client'

import type { Output } from '@quire/pdf-client/types'
import { site } from './site'

/** Tools this server build can run (engines in apps/backend/app/engines). */
export const SERVER_READY = new Set(['compress', 'repair', 'protect', 'unlock', 'word-to-pdf', 'powerpoint-to-pdf', 'excel-to-pdf', 'ocr', 'pdf-to-word',
  'pdf-to-excel', 'pdf-to-powerpoint', 'pdf-to-markdown', 'pdf-to-pdfa', 'redact', 'html-to-pdf', 'translate'])

export class JobError extends Error {
  constructor(public code: string) {
    super(code)
  }
}

type Created = { job_id: string; job_token: string; links: { self: string; events: string } }
type Done = { artifacts: { name: string; mime: string; url: string }[]; meta?: { engine?: string; untranslated?: number } }

export type ServerOutput = Output & { note?: string }

/** Said next to the result when a simpler fallback engine did the work. */
const ENGINE_NOTES: Record<string, string> = {
  'llm-translate': 'Translated by an AI model. Have someone check it before you rely on it.',
  'libreoffice-pdf-to-docx': 'Converted in basic mode: the text is editable, but the layout may differ from the PDF.',
}

const origin = () => site.apiUrl.replace(/\/api\/v1\/?$/, '')

async function fail(res: Response): Promise<never> {
  const body = await res.json().catch(() => null)
  throw new JobError(body?.error?.code ?? (res.status === 429 ? 'RATE_LIMITED' : 'ENGINE_FAILED'))
}

/**
 * Upload -> follow progress over SSE -> download results into memory -> delete on the server.
 * Deleting right away means the server copy lives only as long as the job itself.
 */
export async function runServerTool(
  toolId: string,
  files: File[],
  options: Record<string, unknown>,
  onProgress: (pct: number, stage: string) => void,
  sourceUrl?: string,
): Promise<ServerOutput[]> {
  if (!site.apiUrl) throw new JobError('NO_SERVER')
  const form = new FormData()
  form.set('tool', toolId)
  form.set('options', JSON.stringify(options))
  files.forEach((f) => form.append('files', f, f.name))
  if (sourceUrl) form.set('source_url', sourceUrl)
  onProgress(0, sourceUrl ? 'Sending' : 'Uploading')
  const res = await fetch(`${site.apiUrl}/jobs`, { method: 'POST', body: form })
  if (!res.ok) await fail(res)
  const job = (await res.json()) as Created
  const auth = { 'X-Job-Token': job.job_token }

  const done = await new Promise<Done>((resolve, reject) => {
    const es = new EventSource(`${origin()}${job.links.events}?t=${encodeURIComponent(job.job_token)}`)
    es.addEventListener('progress', (e) => {
      const p = JSON.parse((e as MessageEvent).data)
      onProgress(p.pct, p.status === 'queued' && p.queue_position ? `Waiting (${p.queue_position} ahead)` : p.stage || 'Working')
    })
    es.addEventListener('succeeded', (e) => {
      es.close()
      resolve(JSON.parse((e as MessageEvent).data) as Done)
    })
    es.addEventListener('failed', (e) => {
      es.close()
      reject(new JobError(JSON.parse((e as MessageEvent).data).code ?? 'ENGINE_FAILED'))
    })
    es.onerror = () => {
      es.close()
      reject(new JobError('CONNECTION_LOST'))
    }
  })

  onProgress(1, 'Downloading')
  const left = done.meta?.untranslated
  const note = left
    ? `${left} ${left === 1 ? 'piece' : 'pieces'} of text could not be translated reliably and stayed in the original language.`
    : ENGINE_NOTES[done.meta?.engine ?? '']
  const outputs = await Promise.all(
    done.artifacts.map(async (a) => {
      const r = await fetch(`${origin()}${a.url}`, { headers: auth })
      if (!r.ok) await fail(r)
      return { name: a.name, mime: a.mime, bytes: new Uint8Array(await r.arrayBuffer()), note }
    }),
  )
  fetch(`${origin()}${job.links.self}`, { method: 'DELETE', headers: auth }).catch(() => {})
  return outputs
}
