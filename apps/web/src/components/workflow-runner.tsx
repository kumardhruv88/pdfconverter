'use client'

import { Check, CircleAlert, LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { ERRORS } from '@/lib/errors'
import type { ServerOutput } from '@/lib/jobs'
import { runsLocally, runTool, toFile } from '@/lib/run-tool'
import { toOptions } from '@/lib/schema-form'
import { getTool } from '@/lib/tools'
import { checkSteps, questionsFor, runSteps, StepError, typesOf, type Step } from '@/lib/workflows'
import { OptionsForm } from './options-form'
import { Results } from './results'

/** Asks for missing values, runs the steps one by one and shows the result. Starts only on a click. */
export function WorkflowRunner({ steps, files, name }: { steps: Step[]; files: File[]; name: string }) {
  const { t: tr } = useT()
  const [answers, setAnswers] = useState<Record<string, unknown>[]>([])
  const [at, setAt] = useState<{ step: number; pct: number; stage: string } | null>(null)
  const [failed, setFailed] = useState<{ step: number; message: string } | null>(null)
  const [outputs, setOutputs] = useState<ServerOutput[]>([])

  const issues = checkSteps(steps, typesOf(files))
  const questions = questionsFor(steps)
  const answered = questions.every((q) => String(answers[q.step]?.[q.field.key] ?? '') !== '')
  const uploads = steps.filter((s) => {
    const tool = getTool(s.tool)
    return tool && !runsLocally(tool, s.options)
  })
  const done = outputs.length > 0
  const result = useRef<HTMLHeadingElement>(null)
  const plan = JSON.stringify(steps)
  useEffect(() => setOutputs([]), [files, plan]) // a result belongs to the files and steps it was made with
  useEffect(() => {
    if (outputs.length) result.current?.focus()
  }, [outputs])

  async function run() {
    if (at) return
    setFailed(null)
    setOutputs([])
    setAt({ step: 0, pct: 0, stage: 'Starting' })
    try {
      const values = steps.map((_, i) => {
        const fields = questions.filter((q) => q.step === i).map((q) => q.field)
        return toOptions(fields, answers[i] ?? {})
      })
      setOutputs(await runSteps(steps, files, values, runTool, toFile, (step, pct, stage) => setAt({ step, pct, stage })))
      setAnswers([]) // passwords don't stay in memory longer than needed
    } catch (e) {
      const { step, code } = e instanceof StepError ? e : { step: 0, code: '' }
      setFailed({ step, message: ERRORS[code] ?? 'Something went wrong in this step.' })
    } finally {
      setAt(null)
    }
  }

  return (
    <div className="space-y-5">
      <ol className="space-y-2">
        {steps.map((s, i) => {
          const issue = issues.find((x) => x.step === i)
          const running = at?.step === i
          const finished = done || (at !== null && i < at.step) || (failed !== null && i < failed.step)
          return (
            <li key={i} className="flex gap-3">
              <span className="w-4 shrink-0 pt-0.5 tabular-nums text-xs text-ink-2">
                {failed?.step === i ? <CircleAlert aria-label={tr('Failed')} size={14} className="text-danger" />
                  : running ? <LoaderCircle aria-label={tr('Running')} size={14} className="animate-spin motion-reduce:animate-none" />
                  : finished ? <Check aria-label={tr('Done')} size={14} /> : i + 1}
              </span>
              <span>
                <span className="font-medium">{tr(getTool(s.tool)?.name ?? s.tool)}</span>
                {s.reason && <span className="text-ink-2"> · {s.reason}</span>}
                {running && <span className="ml-2 tabular-nums text-xs text-ink-2">{tr(at.stage)} {Math.round(at.pct * 100)}%</span>}
                {issue && <span className="block text-sm text-warn">{tr(issue.message, { tool: tr(getTool(s.tool)?.name ?? s.tool) })}</span>}
                {failed?.step === i && <span role="alert" className="block text-sm text-danger">{tr(failed.message)}</span>}
              </span>
            </li>
          )
        })}
      </ol>

      {!issues.length && questions.map((q) => (
        <div key={`${q.step}-${q.field.key}`} className="max-w-sm">
          <p className="mb-1 text-xs text-ink-2">{tr(getTool(steps[q.step]!.tool)!.name)}</p>
          <OptionsForm
            fields={[q.field]}
            values={answers[q.step] ?? {}}
            idPrefix={`step-${q.step}`}
            onChange={(key, v) => setAnswers((all) => steps.map((_, i) => (i === q.step ? { ...all[i], [key]: v } : (all[i] ?? {}))))}
          />
        </div>
      ))}

      <p className="text-xs text-ink-2">
        {uploads.length
          ? tr('These steps upload your file to the Quire server, which deletes it right after: {tools}.', { tools: uploads.map((s) => tr(getTool(s.tool)!.name)).join(', ') })
          : tr('Every step runs on your device. Files never leave your browser.')}
      </p>
      <button
        onClick={() => void run()}
        disabled={!at && (!files.length || !answered || issues.length > 0)}
        aria-disabled={at !== null} // stays focusable while it works
        className="press rounded-full bg-accent px-5 py-2 font-medium text-on-accent disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:opacity-60"
      >
        {at ? tr('Working…') : done ? tr('Run again') : tr('Run')}
      </button>
      {!files.length && <span className="ml-3 text-xs text-ink-2">{tr('Add a file first.')}</span>}
      <p role="status" className="sr-only">{at ? tr('Working…') : done ? tr('Done.') : ''}</p>
      {done && (
        <section aria-label={tr('Result')} className="animate-settle space-y-3">
          <h3 ref={result} tabIndex={-1} className="font-display text-2xl">{tr('Done.')}</h3>
          <Results outputs={outputs} zipName={name.replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').slice(0, 60) || 'workflow'} />
        </section>
      )}
    </div>
  )
}
