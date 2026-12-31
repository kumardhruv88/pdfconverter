'use client'

import { Sparkles } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { ApiUnavailable, planWorkflow, type PlanResponse } from '@/lib/api'
import { guessMime, typesFor } from '@/lib/agent-helpers'
import { inspectPdf } from '@/lib/pdfjs'
import { newId } from '@/lib/id'
import { loadWorkflows, saveWorkflows } from '@/lib/workflows'
import { useFiles } from './files-provider'
import { WorkflowRunner } from './workflow-runner'

/** "Tell Quire what you need": goal -> plan cards. Nothing runs without a click (ADR-0007). */
export function AgentBar() {
  const { t } = useT()
  const { files } = useFiles()
  const [goal, setGoal] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<PlanResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState('')
  const plan = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (result?.plan) plan.current?.focus()
  }, [result])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!goal.trim() || busy) return
    setBusy(true)
    setError(null)
    setResult(null)
    setSaved('')
    try {
      // only facts leave the device, no file and no name: a scan needs OCR first, a locked file its password
      const facts = await Promise.all(
        files.slice(0, 20).map(async (f) => {
          const type = typesFor(f.type || guessMime(f.name))[0] ?? 'pdf'
          const base = { type, size_mb: f.size / 1_048_576 }
          if (type !== 'pdf') return base
          const { pages, textRatio, encrypted, hasForms } = await inspectPdf(f)
          return { ...base, pages, text_ratio: textRatio, encrypted, has_forms: hasForms }
        }),
      )
      setResult(await planWorkflow(goal, facts))
    } catch (err) {
      setError(
        err instanceof ApiUnavailable
          ? t('The agent needs the Quire API. Set NEXT_PUBLIC_API_URL to your Render backend.')
          : t('The agent is unavailable right now. Try again in a moment.'),
      )
    } finally {
      setBusy(false)
    }
  }

  function save() {
    if (!result?.plan) return
    try {
      saveWorkflows(localStorage, [...loadWorkflows(localStorage), { id: newId(), ...result.plan }])
      setSaved(t('Saved.'))
    } catch {
      setSaved(t('This browser does not allow saving.'))
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="flex items-center gap-3 rounded-full border border-rule bg-sheet py-2 pl-6 pr-2 text-lg shadow-sheet focus-within:border-accent">
        <Sparkles aria-hidden size={22} strokeWidth={1.75} className="shrink-0 text-accent" />
        <label htmlFor="goal" className="sr-only">
          {t('Tell Quire what you need')}
        </label>
        <input
          id="goal"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          maxLength={1000}
          placeholder={t('Or tell Quire: "merge these, number the pages and protect it"')}
          data-bare
          className="min-w-0 flex-1 text-ellipsis bg-transparent py-1.5 outline-none"
        />
        <button type="submit" aria-disabled={busy} className="shrink-0 press rounded-full bg-accent px-6 py-2.5 text-base font-medium text-on-accent aria-disabled:opacity-60">
          {busy ? t('Planning…') : t('Plan')}
        </button>
      </form>

      <p role="status" className="sr-only">{busy ? t('Planning…') : ''}</p>
      {error && <p role="alert" className="text-sm text-warn">{error}</p>}
      {result?.refusal && <p role="alert" className="text-sm text-danger">{result.refusal}</p>}
      {result?.plan && (
        <div className="animate-settle panel p-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h3 ref={plan} tabIndex={-1} className="min-w-0 break-words font-display text-xl">{result.plan.name}</h3>
            <span className="tabular-nums text-xs text-ink-2">{result.source === 'rules' ? t('planned by rules') : t('planned by local AI')}</span>
          </div>
          <WorkflowRunner key={JSON.stringify(result.plan)} steps={result.plan.steps} files={files} name={result.plan.name} />
          {result.warnings.map((w) => (
            <p key={w} className="mt-3 text-xs text-warn">
              {w}
            </p>
          ))}
          <p className="mt-4 flex gap-3 text-xs text-ink-2">
            {saved ? <span role="status">{saved}</span> : <button onClick={save} className="underline hover:text-ink">{t('Save as a workflow')}</button>}
            <Link href="/workflows/" className="underline hover:text-ink">{t('Open Workflows')}</Link>
          </p>
        </div>
      )}
    </div>
  )
}
