'use client'

import { FileText } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { hintsFor, type Hint } from '@/lib/inspect'
import { inspectPdf } from '@/lib/pdfjs'
import { getTool, guessMime, suggestFor, toolHref, toolStatus } from '@/lib/tools'
import { DropZone } from './drop-zone'
import { useFiles } from './files-provider'

const POPULAR = [
  ['merge', 'Merge'],
  ['compress', 'Compress'],
  ['pdf-to-word', 'PDF → Word'],
  ['sign', 'Sign'],
  ['ocr', 'OCR'],
  ['jpg-to-pdf', 'JPG → PDF'],
] as const

/** File first, tool second (docs/07 §4.1). */
export function Desk() {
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
    <div className="space-y-5">
      {files.length === 0 ? (
        <DropZone onFiles={setFiles} />
      ) : (
        <div className="animate-settle rounded-[10px] border border-rule bg-sheet p-5">
          <div className="flex flex-wrap gap-3">
            {files.map((f, i) => (
              <span key={i} className="flex items-center gap-2 rounded-md border border-rule px-3 py-2 text-sm">
                <FileText aria-hidden size={16} className="text-ink-2" />
                {f.name}
              </span>
            ))}
            <button onClick={clear} className="ml-auto text-sm text-ink-2 hover:text-danger">
              Clear
            </button>
          </div>
          {hints.length > 0 && (
            <ul className="mt-5 space-y-1" aria-label="Noticed in this file">
              {hints.map((h) => (
                <li key={h.tool} className="text-sm">
                  {h.why}.{' '}
                  <Link href={toolHref(h.tool)} className="font-medium underline decoration-accent underline-offset-4 hover:text-accent">
                    {getTool(h.tool)?.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-5 mb-2 text-sm text-ink-2">What next?</p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((t) => (
              <Link
                key={t.id}
                href={toolHref(t.id)}
                className="rounded-full border border-rule px-4 py-1.5 hover:border-ink-2"
                title={t.summary}
              >
                {t.name}
                {toolStatus(t) !== 'ready' && (
                  <span className="ml-1 font-mono text-[10px] text-ink-2">{toolStatus(t) === 'soon' ? 'soon' : 'server'}</span>
                )}
              </Link>
            ))}
            {!suggestions.length && <span className="text-sm text-ink-2">No tool accepts this file type yet.</span>}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-ink-2">Popular</span>
        {POPULAR.map(([id, label]) => (
          <Link key={id} href={toolHref(id)} className="hover:text-accent">
            {label}
          </Link>
        ))}
      </div>
    </div>
  )
}
