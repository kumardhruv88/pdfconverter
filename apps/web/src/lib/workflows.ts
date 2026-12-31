import { defaultsFor, fieldsFor, toOptions, type Field } from './schema-form'
import { getTool, guessMime, toolStatus, typesForMime, type ToolDef } from './tools'

/** A chain of tools. It runs in the user's browser, step by step; server steps upload only what they need. */
export type Step = { tool: string; options: Record<string, unknown>; reason?: string }
export type Workflow = { id: string; name: string; steps: Step[] }

export const PROMPT = '$prompt' // asked at run time, never saved
export const MAX_STEPS = 8

/** Tools that need a person looking at the page, or that don't produce a file. */
const BY_HAND = new Set(['organize', 'crop', 'edit', 'sign', 'forms', 'scan-to-pdf', 'compare', 'chat', 'pii-scan',
  'crop-image', 'edit-image', 'remove-background', 'blur-faces', 'html-to-image', 'meme'])
export const canAutomate = (tool: ToolDef) => !BY_HAND.has(tool.id)

export const typesOf = (files: { name: string; type: string }[]) => [
  ...new Set(files.flatMap((f) => typesForMime(f.type || guessMime(f.name)).slice(0, 1))),
]

/** `{tool}` in a message stands for the name of the step's tool. */
export type Issue = { step: number; message: string }

/** Would this chain work? `input` = file types going in. */
export function checkSteps(steps: Step[], input: string[]): Issue[] {
  const issues: Issue[] = []
  if (steps.length > MAX_STEPS) issues.push({ step: MAX_STEPS, message: `Use at most ${MAX_STEPS} steps.` })
  let types = input
  let locked = false
  steps.forEach((s, step) => {
    const tool = getTool(s.tool)
    if (!tool) return void issues.push({ step, message: 'Unknown tool.' })
    const add = (message: string) => issues.push({ step, message })
    if (!canAutomate(tool)) add('{tool} needs you to work on the page, so it can’t run by itself.')
    else if (toolStatus(tool) === 'soon') add('{tool} is not built yet.')
    else if (toolStatus(tool) === 'needs-server') add('{tool} needs the Quire server.')
    if (types.length && !types.every((t) => tool.accepts.includes(t))) {
      add(step ? '{tool} can’t use the result of the step before it.' : '{tool} can’t open this kind of file.')
    }
    if (locked && tool.id !== 'unlock') add('The file is password-protected at this point. Move Protect to the end.')
    if (tool.id === 'protect') locked = true
    if (tool.id === 'unlock') locked = false
    types = [tool.produces]
  })
  return issues
}

export type Question = { step: number; field: Field }

/** Values the user has to give when the workflow starts: passwords, and required fields left empty. */
export function questionsFor(steps: Step[]): Question[] {
  return steps.flatMap((s, step) => {
    const tool = getTool(s.tool)
    if (!tool) return []
    return fieldsFor(tool.options)
      .filter((field) => {
        const value = s.options[field.key]
        // "redact this" without saying what: ask
        if (tool.id === 'redact' && field.key === 'terms') return !s.options.terms && !s.options.regex
        const blank = value === undefined || value === ''
        return value === PROMPT || (blank && 'required' in field && field.required && !field.default)
      })
      .map((field) => ({ step, field }))
  })
}

/** Stored options -> values for the options form. */
export function toValues(fields: Field[], options: Record<string, unknown>): Record<string, unknown> {
  const values = defaultsFor(fields)
  for (const f of fields) {
    const v = options[f.key]
    if (v === undefined || v === PROMPT) continue
    values[f.key] = Array.isArray(v) && f.kind === 'lines' ? v.join('\n') : Array.isArray(v) && f.kind === 'list' ? v.join(', ') : v
  }
  return values
}

/** Removes secrets, so a saved workflow never contains a password. */
export function withoutSecrets(steps: Step[]): Step[] {
  return steps.map((s) => {
    const secret = fieldsFor(getTool(s.tool)?.options ?? {}).filter((f) => f.kind === 'password' && f.key in s.options)
    return { ...s, options: { ...s.options, ...Object.fromEntries(secret.map((f) => [f.key, PROMPT])) } }
  })
}

const KEY = 'quire.workflows'

export const loadWorkflows = (store: Pick<Storage, 'getItem'>) => parseWorkflows(store.getItem(KEY) ?? '[]')

/** Keeps only what is a real workflow. The text may come from a file somebody else made. */
export function parseWorkflows(text: string): Workflow[] {
  try {
    const list = JSON.parse(text) as Workflow[]
    return list.filter(
      (w) =>
        typeof w?.id === 'string' &&
        typeof w.name === 'string' &&
        Array.isArray(w.steps) &&
        w.steps.every((s) => getTool(s?.tool) && typeof s.options === 'object' && s.options !== null),
    )
  } catch {
    return []
  }
}

export function saveWorkflows(store: Pick<Storage, 'setItem'>, list: Workflow[]): void {
  store.setItem(KEY, exportWorkflows(list))
}

export const exportWorkflows = (list: Workflow[]) =>
  JSON.stringify(list.map(({ id, name, steps }) => ({ id, name, steps: withoutSecrets(steps) })), null, 2)

export class StepError extends Error {
  constructor(public step: number, public code: string) {
    super(code)
  }
}

type Run<Out> = (
  tool: ToolDef,
  files: File[],
  options: Record<string, unknown>,
  progress: (pct: number, stage: string) => void,
) => Promise<Out[]>

/** Runs every step on the previous step's files. Tools that take one file at a time run once per file. */
export async function runSteps<Out>(
  steps: Step[],
  files: File[],
  answers: Record<string, unknown>[],
  run: Run<Out>,
  toFile: (o: Out) => File,
  onProgress: (step: number, pct: number, stage: string) => void,
): Promise<Out[]> {
  let current = files
  let outputs: Out[] = []
  for (const [step, s] of steps.entries()) {
    const tool = getTool(s.tool)!
    const fields = fieldsFor(tool.options)
    const chosen = Object.fromEntries(Object.entries(s.options).filter(([, v]) => v !== PROMPT))
    const options = { ...toOptions(fields, defaultsFor(fields)), ...chosen, ...answers[step] }
    const batches = tool.multiFile === 'none' ? current.map((f) => [f]) : [current]
    outputs = []
    for (const [i, batch] of batches.entries()) {
      try {
        outputs.push(...(await run(tool, batch, options, (pct, stage) => onProgress(step, (i + pct) / batches.length, stage))))
      } catch (e) {
        throw new StepError(step, (e as { code?: string }).code ?? 'ENGINE_FAILED')
      }
    }
    current = outputs.map(toFile)
  }
  return outputs
}
