'use client'

import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { focusSoon } from '@/lib/focus'
import { newId } from '@/lib/id'
import { fieldsFor, toOptions } from '@/lib/schema-form'
import { getTool, tools, toolStatus } from '@/lib/tools'
import { canAutomate, checkSteps, exportWorkflows, loadWorkflows, MAX_STEPS, parseWorkflows, PROMPT, saveWorkflows, toValues, type Step, type Workflow } from '@/lib/workflows'
import { WorkflowDemo } from './demos/workflow-demo'
import { DropZone } from './drop-zone'
import { useFiles } from './files-provider'
import { OptionsForm } from './options-form'
import { ToolIcon } from './tool-icon'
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
  const { t: tr } = useT()
  const { files, setFiles, addFiles } = useFiles()
  const [saved, setSaved] = useState<Workflow[]>([])
  const [draft, setDraft] = useState<Draft>({ id: null, name: '', steps: [] })
  const [note, setNote] = useState('')
  const [fileNote, setFileNote] = useState('')
  const builder = useRef<HTMLDivElement>(null)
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
    if (found.length) store([...saved, ...found.map((w) => ({ ...w, id: newId() }))], '')
    setFileNote(found.length ? `Added ${found.length}.` : 'No workflows in that file.')
  }
  const save = () => {
    const id = draft.id ?? newId()
    const item = { id, name: draft.name.trim() || tr('My workflow'), steps }
    store(saved.some((w) => w.id === id) ? saved.map((w) => (w.id === id ? item : w)) : [...saved, item], 'Saved in this browser.')
    setDraft((d) => ({ ...d, id, name: item.name }))
  }

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <h2 className="font-display text-2xl">{tr('Start from an example')}</h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {EXAMPLES.map((w) => (
            <li key={w.name}>
              <button
                onClick={() => { setDraft(toDraft({ ...w, name: tr(w.name) })); setNote(''); focusSoon(builder.current, 'input') }}
                className="panel press flex h-full w-full flex-col items-start gap-5 p-5 text-left hover:border-accent hover:shadow-lift"
              >
                <Chain steps={w.steps} />
                <span className="text-lg font-medium leading-tight">{tr(w.name)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    <div ref={builder} className="grid grid-cols-1 gap-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="space-y-6">
        <section className="space-y-2">
          <h2 className="font-display text-2xl">{tr('Saved in this browser')}</h2>
          {!saved.length && <p className="text-sm text-ink-2">{tr('Nothing yet.')}</p>}
          <ul className="space-y-1">
            {saved.map((w) => (
              <li key={w.id} className="flex items-center gap-2">
                <button onClick={() => { setDraft(toDraft(w)); setNote('') }} aria-pressed={draft.id === w.id} className="min-w-0 flex-1 truncate text-left hover:text-accent aria-pressed:font-medium">
                  {w.name}
                </button>
                <button
                  aria-label={tr('Delete {name}', { name: w.name })}
                  onClick={() => {
                    if (!confirm(tr('Delete “{name}”?', { name: w.name }))) return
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
            {saved.length > 0 && <button onClick={download} className="underline hover:text-ink">{tr('Export')}</button>}
            <label className="cursor-pointer underline hover:text-ink focus-within:outline focus-within:outline-2 focus-within:outline-accent">
              {tr('Import')}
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
          <p role="status" className="text-xs text-ink-2">{tr(fileNote)}</p>
        </section>
      </aside>

      <div className="space-y-8">
        <section aria-label={tr('Steps')} className="panel space-y-6 p-5 sm:p-7">
          <div>
            <label htmlFor="workflow-name" className="sr-only">{tr('Name')}</label>
            <input
              id="workflow-name"
              value={draft.name}
              maxLength={80}
              placeholder={tr('Name this workflow')}
              onChange={(e) => edit({ name: e.target.value })}
              data-bare
              className="w-full border-b-2 border-rule bg-transparent pb-2 font-display text-3xl outline-none focus:border-accent focus-visible:rounded-none"
            />
          </div>
          <ol className="space-y-3">
            {draft.steps.map((s, i) => {
              const tool = getTool(s.tool)!
              const fields = formFields(s.tool)
              const issue = issues.find((x) => x.step === i)
              return (
                <li key={s.key} data-stock={tool.category} className="animate-settle rounded-2xl bg-stock/55 p-4">
                  <div className="flex items-center gap-2">
                    <span className="sr-only">{i + 1}</span>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sheet text-stock-ink"><ToolIcon id={s.tool} /></span>
                    <h3 className="ml-1 flex-1 text-lg font-medium">{tr(tool.name)}</h3>
                    <button aria-label={tr('Move {name} up', { name: tr(tool.name) })} disabled={i === 0} onClick={() => move(i, -1)} className="p-1 text-ink-2 hover:text-ink disabled:opacity-30"><ArrowUp size={16} /></button>
                    <button aria-label={tr('Move {name} down', { name: tr(tool.name) })} disabled={i === draft.steps.length - 1} onClick={() => move(i, 1)} className="p-1 text-ink-2 hover:text-ink disabled:opacity-30"><ArrowDown size={16} /></button>
                    <button aria-label={tr('Remove {name}', { name: tr(tool.name) })} onClick={() => edit({ steps: draft.steps.filter((x) => x.key !== s.key) })} className="p-1 text-ink-2 hover:text-danger"><X size={16} /></button>
                  </div>
                  {issue && <p className="mt-1 text-sm text-warn">{tr(issue.message, { tool: tr(tool.name) })}</p>}
                  {hasPassword(s.tool) && <p className="mt-1 text-sm text-ink-2">{tr('You’ll be asked for the password on every run. It is never saved.')}</p>}
                  {fields.length > 0 && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-sm text-ink-2 hover:text-ink">{tr('Options')}</summary>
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
              <label htmlFor="add-step" className="sr-only">{tr('Add a step')}</label>
              <select
                id="add-step"
                value=""
                onChange={(e) => e.target.value && edit({ steps: [...draft.steps, newStep(e.target.value)] })}
                className="rounded-full border-2 border-dashed border-accent/40 bg-sheet px-4 py-2.5 font-medium text-accent hover:border-accent"
              >
                <option value="">{choices.length ? tr('Add a step…') : tr('Nothing can follow this step')}</option>
                {choices.map((t) => <option key={t.id} value={t.id}>{tr(t.name)}</option>)}
              </select>
            </div>
          )}
          {!draft.steps.length && <WorkflowDemo />}
          {draft.steps.length > 0 && (
            <div className="flex items-center gap-3 text-sm">
              <button onClick={save} className="rounded-full border border-accent text-accent hover:bg-accent/5 px-4 py-1.5">{draft.id ? tr('Save changes') : tr('Save')}</button>
              <span role="status" className="text-ink-2">{tr(note)}</span>
            </div>
          )}
        </section>

        {draft.steps.length > 0 && (
          <section aria-label={tr('Run')} className="panel space-y-5 p-5 sm:p-7">
            <h2 className="font-display text-2xl">{tr('Run it')}</h2>
            {files.length > 0 && (
              <p className="break-words text-sm text-ink-2">
                {files.map((f) => f.name).join(', ')}{' '}
                <button onClick={() => setFiles([])} className="ml-2 underline hover:text-danger">{tr('Clear')}</button>
              </p>
            )}
            <DropZone onFiles={addFiles} compact />
            <WorkflowRunner key={draft.steps.map((s) => s.key).join()} steps={steps} files={files} name={draft.name || tr('workflow')} />
          </section>
        )}
      </div>
    </div>
    </div>
  )
}

/** The tools of a workflow, in order, as small sheets. */
function Chain({ steps }: { steps: Step[] }) {
  return (
    <span aria-hidden className="flex items-center">
      {steps.map((s, i) => (
        <span key={i} data-stock={getTool(s.tool)!.category} className="flex items-center">
          {i > 0 && <span className="h-0.5 w-6 bg-rule" />}
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-stock text-stock-ink"><ToolIcon id={s.tool} size={22} /></span>
        </span>
      ))}
    </span>
  )
}
