'use client'

import { FileText } from 'lucide-react'
import Link from 'next/link'
import { suggestFor, toolHref, toolStatus } from '@/lib/tools'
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
