'use client'

import { useEffect, useState } from 'react'
import { JobError } from './jobs'
import { site } from './site'

/** The optional language model on the Quire server. It gets the extracted text, never the file. */

async function call<T>(path: string, init?: RequestInit & { token?: string }): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${site.apiUrl}/ai${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.token ? { 'X-Session-Token': init.token } : {}) },
    })
  } catch {
    throw new JobError('CONNECTION_LOST')
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new JobError(body?.error?.code ?? 'ENGINE_FAILED')
  }
  return (res.status === 204 ? undefined : await res.json()) as T
}

/** Does this server have a model? Null until we know. */
export function useAiAvailable(): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(site.apiUrl ? null : false)
  useEffect(() => {
    if (!site.apiUrl) return
    call<{ llm: boolean }>('/status').then((s) => setAvailable(s.llm), () => setAvailable(false))
  }, [])
  return available
}

export const summarizeWithAi = (pages: string[], length: string) =>
  call<{ lines: string[] }>('/summarize', { method: 'POST', body: JSON.stringify({ pages, length }) })

export type AiAnswer = { text: string; found: boolean; pages: number[]; sources: { page: number; text: string }[]; notes: string[] }

export async function openAiSession(pages: string[]) {
  const made = await call<{ session_id: string; session_token: string }>('/sessions', { method: 'POST', body: JSON.stringify({ pages }) })
  const token = made.session_token
  return {
    ask: (question: string) => call<AiAnswer>(`/sessions/${made.session_id}/ask`, { method: 'POST', body: JSON.stringify({ question }), token }),
    close: () => call<void>(`/sessions/${made.session_id}`, { method: 'DELETE', token }).catch(() => {}),
  }
}
export type AiSession = Awaited<ReturnType<typeof openAiSession>>
