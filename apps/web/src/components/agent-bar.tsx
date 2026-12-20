'use client'

import { Sparkles } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { ApiUnavailable, planWorkflow, type PlanResponse } from '@/lib/api'
import { getTool, guessMime, toolHref, typesFor } from '@/lib/agent-helpers'
import { useFiles } from './files-provider'

/** "Tell Quire what you need": goal -> plan cards. Nothing runs without a click (ADR-0007). */
export function AgentBar() {
  const { files } = useFiles()
  const [goal, setGoal] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<PlanResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!goal.trim()) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const facts = files.map((f) => ({ type: typesFor(f.type || guessMime(f.name))[0] ?? 'pdf', size_mb: f.size / 1_048_576 }))
      setResult(await planWorkflow(goal, facts))
    } catch (err) {
      setError(
        err instanceof ApiUnavailable
          ? 'The agent needs the Quire API. Set NEXT_PUBLIC_API_URL to your Render backend.'
          : 'The agent is unavailable right now. Try again in a moment.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="flex items-center gap-3 rounded-full border border-rule bg-sheet px-4 py-2">
        <Sparkles aria-hidden size={16} className="text-accent" />
        <label htmlFor="goal" className="sr-only">
          Tell Quire what you need
        </label>
        <input
          id="goal"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          maxLength={1000}
          placeholder='Or tell Quire: "merge these, number the pages and protect it"'
          className="flex-1 bg-transparent py-1 outline-none"
        />
        <button type="submit" disabled={busy} className="rounded-full bg-ink px-4 py-1.5 text-sm text-paper disabled:opacity-50">
          {busy ? 'Planning…' : 'Plan'}
        </button>
      </form>

      {error && <p className="text-sm text-warn">{error}</p>}
      {result?.refusal && <p className="text-sm text-danger">{result.refusal}</p>}
      {result?.plan && (
        <div className="animate-settle rounded-[10px] border border-rule bg-sheet p-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className="font-display text-xl">{result.plan.name}</h3>
            <span className="font-mono text-xs text-ink-2">planned by {result.source === 'rules' ? 'rules' : 'local AI'}</span>
          </div>
          <ol className="space-y-2">
            {result.plan.steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="font-mono text-xs text-ink-2">{i + 1}</span>
                <span>
                  <Link href={toolHref(s.tool)} className="font-medium hover:text-accent">
                    {getTool(s.tool)?.name ?? s.tool}
                  </Link>
                  {s.reason && <span className="text-ink-2"> — {s.reason}</span>}
                </span>
              </li>
            ))}
          </ol>
          {result.warnings.map((w) => (
            <p key={w} className="mt-3 text-xs text-warn">
              {w}
            </p>
          ))}
          <p className="mt-4 text-xs text-ink-2">Running whole plans arrives with Workflows. For now, open each step.</p>
        </div>
      )}
    </div>
  )
}
