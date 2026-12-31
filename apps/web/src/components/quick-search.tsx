'use client'

import { Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { toolHref, tools } from '@/lib/tools'
import { ToolIcon } from './tool-icon'

/** Jump to any tool from anywhere: Ctrl+K, ⌘K or "/". */
export function QuickSearch() {
  const { t } = useT()
  const router = useRouter()
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)

  const found = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const score = (x: (typeof tools)[number]) => {
      const names = `${x.name} ${t(x.name)}`.toLowerCase()
      const rest = `${x.summary} ${t(x.summary)} ${x.keywords.join(' ')}`.toLowerCase()
      return words.every((w) => names.includes(w)) ? 2 : words.every((w) => names.includes(w) || rest.includes(w)) ? 1 : 0
    }
    return tools.map((x) => [score(x), x] as const).filter(([s]) => s).sort((a, b) => b[0] - a[0]).map(([, x]) => x).slice(0, 8)
  }, [q, t])

  const open = () => {
    setQ('')
    setAt(0)
    if (!dialog.current?.open) dialog.current?.showModal()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        e.preventDefault()
        open()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const go = (id: string) => {
    dialog.current?.close()
    router.push(toolHref(id))
  }
  const step = (d: number) => {
    const next = (at + d + found.length) % Math.max(1, found.length)
    setAt(next)
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <>
      <button type="button" onClick={open} aria-label={t('Find a tool')} className="flex items-center gap-2 rounded-full border border-rule bg-sheet p-2 text-sm text-ink-2 hover:border-ink-2 hover:text-ink md:px-3 md:py-1.5">
        <Search aria-hidden size={16} /> <span aria-hidden className="max-md:hidden">{t('Find a tool')}</span> <kbd aria-hidden className="rounded bg-paper px-1.5 text-xs max-md:hidden">{'Ctrl K'}</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label={t('Find a tool')}
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="quick m-auto mt-[12vh] w-[min(38rem,calc(100vw-2rem))] overflow-hidden rounded-3xl bg-sheet p-0 text-ink shadow-lift"
      >
        <div className="flex items-center gap-3 border-b border-rule px-5">
          <Search aria-hidden size={20} className="shrink-0 text-accent" />
          <input
            data-bare
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="quick-list"
            aria-activedescendant={found[at] ? `quick-${found[at].id}` : undefined}
            aria-label={t('Find a tool')}
            placeholder={t('What do you want to do?')}
            autoComplete="off"
            value={q}
            onChange={(e) => { setQ(e.target.value); setAt(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                step(e.key === 'ArrowDown' ? 1 : -1)
              } else if (e.key === 'Enter' && found[at]) go(found[at].id)
            }}
            className="w-full bg-transparent py-4 text-lg outline-none"
          />
        </div>
        <ul ref={list} id="quick-list" role="listbox" aria-label={t('Tool library')} className="max-h-[50vh] overflow-y-auto p-2">
          {found.map((x, i) => (
            <li
              key={x.id}
              id={`quick-${x.id}`}
              role="option"
              aria-selected={i === at}
              data-stock={x.category}
              onPointerMove={() => setAt(i)}
              onClick={() => go(x.id)}
              className={`flex cursor-pointer items-center gap-3 rounded-2xl p-2.5 ${i === at ? 'bg-stock' : ''}`}
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stock text-stock-ink"><ToolIcon id={x.id} /></span>
              <span className="min-w-0"><span className="block font-medium">{t(x.name)}</span><span className="block truncate text-sm text-ink-2">{t(x.summary)}</span></span>
            </li>
          ))}
        </ul>
        {!found.length && <p role="status" className="px-6 pb-6 text-ink-2">{t('No tool matches “{q}”.', { q })}</p>}
      </dialog>
    </>
  )
}
