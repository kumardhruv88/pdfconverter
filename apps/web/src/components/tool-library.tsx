'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useT } from '@/i18n'
import { categories, categoryInk, toolHref, tools, toolStatus } from '@/lib/tools'

/** Dense rows per category instead of a wall of cards (docs/07 §4.1). */
export function ToolLibrary({ searchable = false }: { searchable?: boolean }) {
  const { t: tr } = useT()
  const [q, setQ] = useState('')
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return tools
    return tools.filter((t) => [t.name, t.summary, tr(t.name), tr(t.summary), ...t.keywords].some((s) => s.toLowerCase().includes(needle)))
  }, [q, tr])

  const Heading = searchable ? 'h2' : 'h3' // the full list has no heading above the groups
  return (
    <section aria-label={tr('Tool library')} className="space-y-1">
      {searchable && (
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={tr('Search tools: compress, sign, excel…')}
          placeholder={tr('Search tools: compress, sign, excel…')}
          className="mb-6 w-full rounded-[10px] border border-rule bg-sheet px-4 py-3 outline-none focus:border-accent"
        />
      )}
      {categories.map((c) => {
        const items = filtered.filter((t) => t.category === c.id)
        if (!items.length) return null
        return (
          <div key={c.id} className="grid grid-cols-[10rem_1fr] gap-4 border-t border-rule py-3">
            <Heading className="border-l-[3px] pl-3 text-sm font-medium" style={{ borderColor: categoryInk(c.id) }}>
              {tr(c.name)}
            </Heading>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {items.map((t) => (
                <li key={t.id}>
                  <Link href={toolHref(t.id)} title={tr(t.summary)} className="text-ink hover:text-accent">
                    {tr(t.name)}
                  </Link>
                  {toolStatus(t) !== 'ready' && (
                    <span className="ml-1 align-super font-mono text-[10px] text-ink-2">
                      {toolStatus(t) === 'soon' ? tr('soon') : tr('server')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      {!filtered.length && <p className="py-6 text-ink-2">{tr('No tool matches “{q}”.', { q })}</p>}
    </section>
  )
}
