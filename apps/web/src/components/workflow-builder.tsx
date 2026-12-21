'use client'

import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { fieldsFor, toOptions } from '@/lib/schema-form'
import { getTool, tools, toolStatus } from '@/lib/tools'
import { canAutomate, checkSteps, exportWorkflows, loadWorkflows, MAX_STEPS, parseWorkflows, PROMPT, saveWorkflows, toValues, type Step, type Workflow } from '@/lib/workflows'
import { DropZone } from './drop-zone'
import { useFiles } from './files-provider'
import { OptionsForm } from './options-form'
import { WorkflowRunner } from './workflow-runner'

type Draft = { id: string | null; name: string; steps: { key: number; tool: string; values: Record<string, unknown> }[] }

const EXAMPLES: { name: string; steps: Step[] }[] = [
  { name: 'Scan to small, searchable PDF', steps: [{ tool: 'ocr', options: {} }, { tool: 'compress', options: { level: 'recommended' } }] },
  { name: 'Send as confidential', steps: [{ tool: 'watermark', options: { text: 'CONFIDENTIAL' } }, { tool: 'page-numbers', options: {} }, { tool: 'protect', options: { password: PROMPT } }] },
  { name: 'Merge and number pages', steps: [{ tool: 'merge', options: {} }, { tool: 'page-numbers', options: {} }] },
]

let nextKey = 0
const formFields = (tool: string) => fieldsFor(getTool(tool)!.options).filter((f) => f.kind !== 'password')
const hasPassword = (tool: string) => fieldsFor(getTool(tool)!.options).some((f) => f.kind === 'password')
const newStep = (tool: string, options: Record<string, unknown> = {}) => ({ key: nextKey++, tool, values: toValues(formFields(tool), options) })
const toDraft = (w: { id?: string; name: string; steps: Step[] }): Draft => ({
  id: w.id ?? null,
  name: w.name,
  steps: w.steps.map((s) => newStep(s.tool, s.options)),
})
const toSteps = (d: Draft): Step[] =>
  d.steps.map((s) => {
    const secrets = fieldsFor(getTool(s.tool)!.options).filter((f) => f.kind === 'password' && 'required' in f && f.required)
    return { tool: s.tool, options: { ...toOptions(formFields(s.tool), s.values), ...Object.fromEntries(secrets.map((f) => [f.key, PROMPT])) } }
  })

/** Build, save and run chains of tools. Saved in this browser only. */
export function WorkflowBuilder() {
  const { files, setFiles, addFiles } = useFiles()
  const [saved, setSaved] = useState<Workflow[]>([])
  const [draft, setDraft] = useState<Draft>({ id: null, name: '', steps: [] })
  const [note, setNote] = useState('')
  const [fileNote, setFileNote] = useState('')
  useEffect(() => setSaved(loadWorkflows(localStorage)), [])

  const steps = toSteps(draft)
  const issues = checkSteps(steps, [])
  const last = draft.steps.at(-1)
  const lastTool = last && getTool(last.tool)
  const choices = tools.filter((t) => canAutomate(t) && toolStatus(t) !== 'soon' && (!lastTool || t.accepts.includes(lastTool.produces)))
  const edit = (change: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...change }))
    setNote('')
  }
  const move = (i: number, d: -1 | 1) => {
    const next = [...draft.steps]
    ;[next[i], next[i + d]] = [next[i + d]!, next[i]!]
    edit({ steps: next })
  }
  const store = (list: Workflow[], message: string) => {
    try {
      saveWorkflows(localStorage, list)
      setSaved(list)
      setNote(message)
    } catch {
      setNote('This browser does not allow saving. You can still run the workflow.')
    }
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportWorkflows(saved)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: 'quire-workflows.json' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  const upload = async (file?: File) => {
    if (!file) return
    const found = file.size < 1_000_000 ? parseWorkflows(await file.text()) : []
    if (found.length) store([...saved, ...found.map((w) => ({ ...w, id: crypto.randomUUID() }))], '')
    setFileNote(found.length ? `Added ${found.length}.` : 'No workflows in that file.')
  }
  const save = () => {
    const id = draft.id ?? crypto.randomUUID()
    const item = { id, name: draft.name.trim() || 'My workflow', steps }
    store(saved.some((w) => w.id === id) ? saved.map((w) => (w.id === id ? item : w)) : [...saved, item], 'Saved in this browser.')
    setDraft((d) => ({ ...d, id, name: item.name }))
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[16rem_1fr]">
      <aside className="space-y-6">
        <section className="space-y-2">
          <h2 className="text-sm font-medium">Saved in this browser</h2>
          {!saved.length && <p className="text-sm text-ink-2">Nothing yet.</p>}
          <ul className="space-y-1">
            {saved.map((w) => (
              <li key={w.id} className="flex items-center gap-2">
                <button onClick={() => { setDraft(toDraft(w)); setNote('') }} aria-pressed={draft.id === w.id} className="min-w-0 flex-1 truncate text-left hover:text-accent aria-pressed:font-medium">
                  {w.name}
                </button>
                <button
                  aria-label={`Delete ${w.name}`}
                  onClick={() => {
                    if (!confirm(`Delete “${w.name}”?`)) return
                    store(saved.filter((x) => x.id !== w.id), 'Deleted.')
                    if (draft.id === w.id) setDraft((d) => ({ ...d, id: null }))
                  }}
                  className="p-1 text-ink-2 hover:text-danger"
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-3 text-xs text-ink-2">
            {saved.length > 0 && <button onClick={download} className="underline hover:text-ink">Export</button>}
            <label className="cursor-pointer underline hover:text-ink focus-within:outline focus-within:outline-2 focus-within:outline-accent">
              Import
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => {
                  void upload(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
          </div>
          <p role="status" className="text-xs text-ink-2">{fileNote}</p>
        </section>
        <section className="space-y-2">
          <h2 className="text-sm font-medium">Start from an example</h2>
          <ul className="space-y-1">
            {EXAMPLES.map((w) => (
              <li key={w.name}>
                <button onClick={() => { setDraft(toDraft(w)); setNote('') }} className="text-left text-ink-2 hover:text-ink">{w.name}</button>
              </li>
            ))}
          </ul>
        </section>
      </aside>

      <div className="space-y-8">
        <section aria-label="Steps" className="space-y-4">
          <div>
            <label htmlFor="workflow-name" className="sr-only">Name</label>
            <input
              id="workflow-name"
              value={draft.name}
              maxLength={80}
              placeholder="Name this workflow"
              onChange={(e) => edit({ name: e.target.value })}
              className="w-full border-b border-rule bg-transparent pb-2 font-display text-3xl outline-none focus:border-accent"
            />
          </div>
          <ol className="space-y-3">
            {draft.steps.map((s, i) => {
              const tool = getTool(s.tool)!
              const fields = formFields(s.tool)
              const issue = issues.find((x) => x.step === i)
              return (
                <li key={s.key} className="rounded-[10px] border border-rule bg-sheet p-4">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-ink-2">{i + 1}</span>
                    <h3 className="flex-1 font-medium">{tool.name}</h3>
                    <button aria-label={`Move ${tool.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="p-1 text-ink-2 hover:text-ink disabled:opacity-30"><ArrowUp size={16} /></button>
                    <button aria-label={`Move ${tool.name} down`} disabled={i === draft.steps.length - 1} onClick={() => move(i, 1)} className="p-1 text-ink-2 hover:text-ink disabled:opacity-30"><ArrowDown size={16} /></button>
                    <button aria-label={`Remove ${tool.name}`} onClick={() => edit({ steps: draft.steps.filter((x) => x.key !== s.key) })} className="p-1 text-ink-2 hover:text-danger"><X size={16} /></button>
                  </div>
                  {issue && <p className="mt-1 text-sm text-warn">{issue.message}</p>}
                  {hasPassword(s.tool) && <p className="mt-1 text-sm text-ink-2">You’ll be asked for the password on every run. It is never saved.</p>}
                  {fields.length > 0 && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-sm text-ink-2 hover:text-ink">Options</summary>
                      <div className="pt-3">
                        <OptionsForm
                          fields={fields}
                          values={s.values}
                          idPrefix={`s${s.key}`}
                          onChange={(k, v) => edit({ steps: draft.steps.map((x) => (x.key === s.key ? { ...x, values: { ...x.values, [k]: v } } : x)) })}
                        />
                      </div>
                    </details>
                  )}
                </li>
              )
            })}
          </ol>
          {draft.steps.length < MAX_STEPS && (
            <div className="flex items-center gap-2">
              <Plus aria-hidden size={16} className="text-ink-2" />
              <label htmlFor="add-step" className="sr-only">Add a step</label>
              <select
                id="add-step"
                value=""
                onChange={(e) => e.target.value && edit({ steps: [...draft.steps, newStep(e.target.value)] })}
                className="rounded-md border border-rule bg-paper px-3 py-2 text-sm"
              >
                <option value="">{choices.length ? 'Add a step…' : 'Nothing can follow this step'}</option>
                {choices.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          )}
          {draft.steps.length > 0 && (
            <div className="flex items-center gap-3 text-sm">
              <button onClick={save} className="rounded-full border border-ink px-4 py-1.5">{draft.id ? 'Save changes' : 'Save'}</button>
              <span role="status" className="text-ink-2">{note}</span>
            </div>
          )}
        </section>

        {draft.steps.length > 0 && (
          <section aria-label="Run" className="space-y-4 border-t border-rule pt-6">
            <h2 className="font-display text-2xl">Run it</h2>
            {files.length > 0 && (
              <p className="text-sm text-ink-2">
                {files.map((f) => f.name).join(', ')}{' '}
                <button onClick={() => setFiles([])} className="ml-2 underline hover:text-danger">Clear</button>
              </p>
            )}
            <DropZone onFiles={addFiles} compact />
            <WorkflowRunner key={draft.steps.map((s) => s.key).join()} steps={steps} files={files} name={draft.name || 'workflow'} />
          </section>
        )}
      </div>
    </div>
  )
}
