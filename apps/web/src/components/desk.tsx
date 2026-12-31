'use client'

import { FileText } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useT } from '@/i18n'
import { hintsFor, type Hint } from '@/lib/inspect'
import { inspectPdf } from '@/lib/pdfjs'
import { getTool, guessMime, suggestFor, toolHref, toolStatus } from '@/lib/tools'
import { DropZone } from './drop-zone'
import { useFiles } from './files-provider'
import { ToolIcon } from './tool-icon'

/** File first, tool second (docs/07 §4.1). */
export function Desk() {
  const { t: tr } = useT()
  const { files, setFiles, clear } = useFiles()
  const suggestions = suggestFor(files)
  const [hints, setHints] = useState<Hint[]>([])

  // installed as an app: PDFs opened from the computer's file manager arrive here
  useEffect(() => {
    type Launch = { files?: { getFile(): Promise<File> }[] }
    const queue = (window as { launchQueue?: { setConsumer(f: (l: Launch) => void): void } }).launchQueue
    queue?.setConsumer((l) => {
      if (l.files?.length) void Promise.all(l.files.map((f) => f.getFile())).then(setFiles)
    })
  }, [setFiles])

  // Smart Inbox: look inside a single PDF, on this device, before suggesting anything
  useEffect(() => {
    setHints([])
    const [only] = files
    if (files.length !== 1 || !only || (only.type || guessMime(only.name)) !== 'application/pdf') return
    let gone = false
    inspectPdf(only).then((f) => !gone && setHints(hintsFor(f)), () => {})
    return () => {
      gone = true
    }
  }, [files])

  return (
    <div>
      {files.length === 0 ? (
        <DropZone bar onFiles={setFiles} />
      ) : (
        <div className="panel animate-settle p-5 sm:p-7">
          <ul className="flex flex-wrap gap-2">
            {files.slice(0, 12).map((f, i) => (
              <li key={i} className="flex min-w-0 max-w-full items-center gap-2 rounded-xl bg-paper px-3 py-2 text-sm">
                <FileText aria-hidden size={16} className="shrink-0 text-accent" />
                <span className="min-w-0 break-all">{f.name}</span>
              </li>
            ))}
            {files.length > 12 && <li className="px-2 py-2 text-sm text-ink-2">+{files.length - 12}</li>}
          </ul>
          {hints.length > 0 && (
            <ul className="mt-5 space-y-2" aria-label={tr('Noticed in this file')}>
              {hints.map((h) => (
                <li key={h.tool}>
                  <Link
                    href={toolHref(h.tool)}
                    data-stock={getTool(h.tool)!.category}
                    className="flex items-center gap-3 rounded-2xl bg-stock px-4 py-3 text-sm hover:shadow-sheet"
                  >
                    <ToolIcon id={h.tool} className="shrink-0 text-stock-ink" />
                    <span className="flex-1">{tr(h.why, { n: h.n ?? '' })}</span>
                    <span className="font-semibold text-stock-ink">{tr(getTool(h.tool)!.name)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <h2 className="mb-3 mt-6 font-display text-2xl">{tr('What next?')}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {suggestions.map((t) => (
              <li key={t.id}>
                <Link
                  href={toolHref(t.id)}
                  data-stock={t.category}
                  title={tr(t.summary)}
                  className="group flex items-center gap-3 rounded-2xl border border-rule p-2 pr-4 font-medium hover:border-stock-ink"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stock text-stock-ink"><ToolIcon id={t.id} /></span>
                  {tr(t.name)}
                  {toolStatus(t) !== 'ready' && <span className="ml-auto text-xs font-normal text-ink-2">{toolStatus(t) === 'soon' ? tr('soon') : tr('server')}</span>}
                </Link>
              </li>
            ))}
          </ul>
          {!suggestions.length && <p className="text-sm text-ink-2">{tr('No tool accepts this file type yet.')}</p>}
          <button onClick={clear} className="mt-5 text-sm text-ink-2 underline underline-offset-4 hover:text-danger">
            {tr('Clear')}
          </button>
        </div>
      )}
    </div>
  )
}
