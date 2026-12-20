'use client'

import { ArrowDown, ArrowUp, Download, FileText, Trash2, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import type { Output } from '@quire/pdf-client/types'
import { runClientTool } from '@/lib/pdf-runner'
import { defaultsFor, fieldsFor, toOptions } from '@/lib/schema-form'
import { acceptFor, getTool, toolHref, toolStatus, tools } from '@/lib/tools'
import { DropZone } from './drop-zone'
import { useFiles } from './files-provider'
import { OptionsForm } from './options-form'
import { PrivacyBadge } from './privacy-badge'

const ERRORS: Record<string, string> = {
  PDF_ENCRYPTED: 'This PDF is password-protected. Unlock it first, then try again.',
  PDF_CORRUPT: 'This PDF looks damaged. Try Repair PDF first.',
  VALIDATION_ERROR: 'Some options are invalid. Check the highlighted values.',
}

const mb = (n: number) => `${(n / 1_048_576).toFixed(n > 10_485_760 ? 0 : 1)} MB`

/** One workspace layout for every tool: Files | Options+action, then Result (docs/07 §4.2). */
export function ToolWorkspace({ toolId }: { toolId: string }) {
  const tool = getTool(toolId)!
  const router = useRouter()
  const { files, setFiles, addFiles } = useFiles()
  const fields = useMemo(() => fieldsFor(tool.options), [tool])
  const [values, setValues] = useState(() => defaultsFor(fields))
  const [progress, setProgress] = useState<{ pct: number; stage: string } | null>(null)
  const [outputs, setOutputs] = useState<(Output & { url: string })[]>([])
  const [error, setError] = useState<string | null>(null)
  const ready = toolStatus(tool) === 'ready'
  const ordered = tool.multiFile === 'ordered'

  useEffect(() => () => outputs.forEach((o) => URL.revokeObjectURL(o.url)), [outputs])

  const move = (i: number, d: -1 | 1) => {
    const next = [...files]
    const j = i + d
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    setFiles(next)
  }

  async function run() {
    setError(null)
    setOutputs([])
    setProgress({ pct: 0, stage: 'Starting' })
    try {
      const result = await runClientTool(tool.id, files, toOptions(fields, values), (pct, stage) => setProgress({ pct, stage }))
      setOutputs(result.map((o) => ({ ...o, url: URL.createObjectURL(new Blob([o.bytes as BlobPart], { type: o.mime })) })))
    } catch (e) {
      const code = (e as { code?: string }).code ?? ''
      setError(ERRORS[code] ?? 'Something went wrong while processing. Your file never left this device.')
    } finally {
      setProgress(null)
    }
  }

  function continueWith(nextId: string) {
    setFiles(outputs.map((o) => new File([o.bytes as BlobPart], o.name, { type: o.mime })))
    router.push(toolHref(nextId))
  }

  const nextTools = tools.filter((t) => t.id !== tool.id && t.accepts.includes('pdf') && toolStatus(t) === 'ready')
  const minFiles = ordered && tool.id === 'merge' ? 2 : 1
  const canRun = ready && files.length >= minFiles && !progress

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <section aria-label="Files" className="space-y-3">
        {files.length > 0 && (
          <ul className="divide-y divide-rule rounded-[10px] border border-rule bg-sheet">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-3 px-4 py-3">
                <FileText aria-hidden size={18} className="text-ink-2" />
                <span className="flex-1 truncate">{f.name}</span>
                <span className="font-mono text-xs text-ink-2">{mb(f.size)}</span>
                {ordered && (
                  <>
                    <button aria-label={`Move ${f.name} up`} onClick={() => move(i, -1)} className="p-1 text-ink-2 hover:text-ink">
                      <ArrowUp size={16} />
                    </button>
                    <button aria-label={`Move ${f.name} down`} onClick={() => move(i, 1)} className="p-1 text-ink-2 hover:text-ink">
                      <ArrowDown size={16} />
                    </button>
                  </>
                )}
                <button
                  aria-label={`Remove ${f.name}`}
                  onClick={() => setFiles(files.filter((_, k) => k !== i))}
                  className="p-1 text-ink-2 hover:text-danger"
                >
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <DropZone onFiles={addFiles} accept={acceptFor(tool)} multiple={tool.multiFile !== 'none'} compact={files.length > 0} />
        {files.length > 0 && (
          <button onClick={() => setFiles([])} className="flex items-center gap-1 text-xs text-ink-2 hover:text-danger">
            <Trash2 size={12} /> Clear all
          </button>
        )}
      </section>

      <aside aria-label="Options" className="space-y-5 rounded-[10px] border border-rule bg-sheet p-5 lg:sticky lg:top-6 lg:self-start">
        <OptionsForm fields={fields} values={values} onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} />
        <PrivacyBadge tool={tool} />
        {ready ? (
          <button
            onClick={run}
            disabled={!canRun}
            className="w-full rounded-full bg-ink py-2.5 text-paper disabled:cursor-not-allowed disabled:opacity-40"
          >
            {progress ? `${progress.stage}… ${Math.round(progress.pct * 100)}%` : `${tool.name} →`}
          </button>
        ) : (
          <p className="rounded-md bg-paper p-3 text-sm text-ink-2">
            This tool is being built (phase {tool.phase}). Server tools go live once the job API ships.
          </p>
        )}
        {ready && files.length < minFiles && <p className="text-xs text-ink-2">Add {minFiles === 2 ? 'at least 2 files' : 'a file'} to start.</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </aside>

      {outputs.length > 0 && (
        <section aria-label="Result" className="animate-settle space-y-4 lg:col-span-2">
          <h2 className="font-display text-3xl">Done.</h2>
          <ul className="space-y-2">
            {outputs.map((o) => (
              <li key={o.name}>
                <a href={o.url} download={o.name} className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-paper">
                  <Download size={16} /> {o.name} <span className="font-mono text-xs opacity-70">{mb(o.bytes.byteLength)}</span>
                </a>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink-2">Continue with</span>
            {nextTools.map((t) => (
              <button key={t.id} onClick={() => continueWith(t.id)} className="rounded-full border border-rule px-3 py-1 hover:border-ink-2">
                {t.name}
              </button>
            ))}
            <Link href="/" className="ml-auto text-ink-2 hover:text-ink">
              Start over
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}
