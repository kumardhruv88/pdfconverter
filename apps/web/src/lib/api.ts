import { site } from './site'

export type PlanStep = { tool: string; options: Record<string, unknown>; reason: string }
export type PlanResponse = {
  plan: { name: string; steps: PlanStep[] } | null
  source: 'rules' | 'llm' | 'none'
  warnings: string[]
  refusal: string | null
}

export class ApiUnavailable extends Error {}

async function post<T>(path: string, body: unknown): Promise<T> {
  if (!site.apiUrl) throw new ApiUnavailable('No API configured')
  const res = await fetch(`${site.apiUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`API ${res.status}`)
  return res.json() as Promise<T>
}

/** Quire Agent: goal -> guarded plan. Never runs anything (docs/12 §3). */
export function planWorkflow(goal: string, files: { type: string; size_mb: number; pages?: number; text_ratio?: number; encrypted?: boolean; has_forms?: boolean }[]) {
  return post<PlanResponse>('/agent/plan', { goal, files: files.length ? files : [{}] })
}
