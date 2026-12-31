/** Smart Inbox: facts about a dropped PDF -> what the user probably wants. Mirrors apps/backend/app/agent/inspect.py. */
export type Facts = {
  pages: number
  textRatio: number
  encrypted: boolean
  hasForms: boolean
  sizeMb: number
  damaged?: boolean
  /** Carries a request for signatures (browser only). */
  toSign?: boolean
}

export type Hint = { tool: string; why: string; n?: number }

export function hintsFor(f: Facts): Hint[] {
  if (f.damaged) return [{ tool: 'repair', why: 'This file looks damaged' }]
  if (f.encrypted) return [{ tool: 'unlock', why: 'This file is password-protected' }]
  const out: Hint[] = []
  if (f.toSign) out.push({ tool: 'sign', why: 'Someone asks you to sign this' })
  const scan = f.pages > 0 && f.textRatio < 0.2
  if (scan) out.push({ tool: 'ocr', why: 'This is a scan: make its text searchable' })
  if (f.hasForms) out.push({ tool: 'forms', why: 'It has a form to fill in' })
  if (f.sizeMb > 20) out.push({ tool: 'compress', why: '{n} MB is too big for most email', n: Math.round(f.sizeMb) })
  if (f.pages > 15 && !scan) out.push({ tool: 'summarize', why: '{n} pages: get the key points first', n: f.pages })
  return out
}
