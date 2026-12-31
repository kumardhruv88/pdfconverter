'use client'

import { Search } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useT } from '@/i18n'
import { categories, toolHref, tools, toolStatus, type ToolDef } from '@/lib/tools'
import { ToolIcon } from './tool-icon'

/** Width of each family's sheet on a wide screen (of 12), and in how many columns its tools stand. */
const SHEETS: Record<string, { span: string; cols?: string }> = {
  organize: { span: 'lg:col-span-5', cols: 'sm:grid-cols-2' },
  optimize: { span: 'lg:col-span-3' },
  edit: { span: 'lg:col-span-4', cols: 'sm:grid-cols-2' },
  'convert-to': { span: 'lg:col-span-6', cols: 'sm:grid-cols-2' },
  'convert-from': { span: 'lg:col-span-6', cols: 'sm:grid-cols-2' },
  security: { span: 'lg:col-span-7', cols: 'sm:grid-cols-2' },
  intelligence: { span: 'lg:col-span-5', cols: 'sm:grid-cols-2' },
  images: { span: 'lg:col-span-12', cols: 'sm:grid-cols-2 lg:grid-cols-4' },
}
const ORDER = Object.keys(SHEETS)
const families = [...categories].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id))

/** One sheet of coloured paper per tool family (docs/07 §4.1). */
export function ToolLibrary({ searchable = false }: { searchable?: boolean }) {
  const { t: tr } = useT()
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const found = useMemo(
    () => (needle ? tools.filter((t) => [t.name, t.summary, tr(t.name), tr(t.summary), ...t.keywords].some((s) => s.toLowerCase().includes(needle))) : []),
    [needle, tr],
  )

  const Heading = searchable ? 'h2' : 'h3' // the full list has no heading above the groups
  return (
    <section aria-label={tr('Tool library')} className="space-y-6">
      {searchable && (
        <div className="panel flex items-center gap-3 px-5 focus-within:border-accent">
          <Search aria-hidden size={22} className="shrink-0 text-accent" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label={tr('Search tools: compress, sign, excel…')}
            placeholder={tr('Search tools: compress, sign, excel…')}
            data-bare
            className="w-full bg-transparent py-4 text-lg outline-none"
          />
        </div>
      )}
      {needle ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {found.map((t) => (
            <li key={t.id} data-stock={t.category} className="rounded-2xl bg-stock p-2"><Tool tool={t} detailed /></li>
          ))}
        </ul>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {families.map((c) => (
            <div key={c.id} data-stock={c.id} className={`folded p-4 pb-5 sm:p-5 ${SHEETS[c.id]?.span ?? 'lg:col-span-6'}`}>
              <Heading className="mb-3 px-2 pr-10 font-display text-2xl text-stock-ink">{tr(c.name)}</Heading>
              <ul className={`grid gap-x-2 gap-y-1 ${SHEETS[c.id]?.cols ?? ''}`}>
                {tools.filter((t) => t.category === c.id).map((t) => <li key={t.id}><Tool tool={t} detailed={searchable} /></li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p role="status" className={needle && !found.length ? 'py-6 text-ink-2' : 'sr-only'}>{needle && !found.length ? tr('No tool matches “{q}”.', { q }) : ''}</p>
    </section>
  )
}

function Tool({ tool, detailed }: { tool: ToolDef; detailed: boolean }) {
  const { t: tr } = useT()
  const status = toolStatus(tool)
  return (
    <Link href={toolHref(tool.id)} title={detailed ? undefined : tr(tool.summary)} className="group flex items-start gap-3 rounded-xl p-2 hover:bg-sheet/75">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-sheet text-stock-ink transition-colors group-hover:bg-stock-ink group-hover:text-sheet">
        <ToolIcon id={tool.id} size={18} />
      </span>
      <span className="min-w-0 self-center">
        <span className="font-medium leading-tight">{tr(tool.name)}</span>
        {status !== 'ready' && <span className="ml-2 text-xs text-stock-ink">{status === 'soon' ? tr('soon') : tr('server')}</span>}
        {detailed && <span className="mt-0.5 block text-sm leading-snug">{tr(tool.summary)}</span>}
      </span>
    </Link>
  )
}
