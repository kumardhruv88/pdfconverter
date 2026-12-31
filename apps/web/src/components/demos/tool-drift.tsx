'use client'

import { Pause, Play } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { useT } from '@/i18n'
import { getTool, toolHref } from '@/lib/tools'
import { ToolIcon } from '../tool-icon'

const POPULAR = ['merge', 'compress', 'edit', 'pdf-to-word', 'sign', 'scan-to-pdf', 'ocr', 'page-numbers', 'jpg-to-pdf', 'redact', 'summarize', 'split']

/** Popular tools drifting by. Stops under the pointer, on keyboard focus, or with the button. */
export function ToolDrift() {
  const { t: tr } = useT()
  const [playing, setPlaying] = useState(true)
  const row = (copy: boolean) => (
    <ul className="flex shrink-0 gap-4 pr-4" inert={copy} aria-hidden={copy || undefined} aria-label={copy ? undefined : tr('Popular')}>
      {POPULAR.map((id) => {
        const tool = getTool(id)!
        return (
          <li key={id} data-stock={tool.category} className="w-64 shrink-0">
            <Link href={toolHref(id)} className="flex h-full items-start gap-3 rounded-2xl bg-stock p-4 transition-transform hover:-translate-y-1">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sheet text-stock-ink"><ToolIcon id={id} size={22} /></span>
              <span className="min-w-0">
                <span className="block font-semibold leading-tight">{tr(tool.name)}</span>
                <span className="mt-1 block text-sm leading-snug">{tr(tool.summary)}</span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
  return (
    <div>
      <div className="drift overflow-x-auto py-2" data-paused={!playing}>
        <div className="drift-row flex w-max">{row(false)}{row(true)}</div>
      </div>
      <button
        type="button"
        onClick={() => setPlaying(!playing)}
        className="mt-2 flex items-center gap-1.5 rounded-full px-3 py-1 text-sm text-ink-2 hover:text-accent motion-reduce:hidden"
      >
        {playing ? <Pause aria-hidden size={14} /> : <Play aria-hidden size={14} />} {playing ? tr('Pause the animation') : tr('Play the animation')}
      </button>
    </div>
  )
}
