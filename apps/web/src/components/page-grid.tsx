'use client'

import { ArrowLeft, ArrowRight, Copy, FilePlus, RotateCw, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { focusSoon } from '@/lib/focus'
import { renderThumbnails } from '@/lib/pdfjs'

export type PageItem = { key: number; source: number; rotate: number } // source: 1-based page, 0 = blank

type Props = { file: File; onChange: (order: number[], rotations: number[]) => void; onLocked: (file: File) => void }

let nextKey = 1

/** Organize PDF: thumbnails with move / rotate / duplicate / delete / insert blank. All buttons, so keyboard works. */
export function PageGrid({ file, onChange, onLocked }: Props) {
  const { t: tr } = useT()
  const [thumbs, setThumbs] = useState<string[]>([])
  const [items, setItems] = useState<PageItem[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setThumbs([])
    setItems([])
    setError(null)
    renderThumbnails(file, 140, {
      count: (n) => setItems(Array.from({ length: n }, (_, i) => ({ key: nextKey++, source: i + 1, rotate: 0 }))),
      page: (i, url) => setThumbs((t) => Object.assign([...t], { [i]: url })),
      stopped: () => cancelled,
    }).catch((e: { code?: string }) => {
      if (cancelled) return
      if (e.code === 'PDF_ENCRYPTED') onLocked(file)
      setError(e.code === 'PDF_ENCRYPTED' ? 'Unlock this PDF to see its pages.' : 'Could not read this PDF.')
    })
    return () => {
      cancelled = true
    }
  }, [file, onLocked])

  useEffect(() => onChange(items.map((i) => i.source), items.map((i) => i.rotate)), [items, onChange])

  const grid = useRef<HTMLOListElement>(null)
  const [spoken, setSpoken] = useState('')

  const update = (fn: (list: PageItem[]) => PageItem[]) => setItems((list) => fn([...list]))
  const move = (idx: number, d: -1 | 1) => {
    const j = idx + d
    if (j < 0 || j >= items.length) return
    update((l) => {
      ;[l[idx], l[j]] = [l[j]!, l[idx]!]
      return l
    })
    const { source } = items[idx]!
    setSpoken(`${tr(source ? `Page ${source}` : 'Blank')}: ${j + 1} / ${items.length}`)
  }

  if (error) return <p role="alert" className="text-danger">{tr(error)}</p>
  if (!items.length) return <p className="text-sm text-ink-2">{tr('Rendering pages…')}</p>

  return (
    <div>
      <p role="status" className="sr-only">{spoken}</p>
      <ol ref={grid} tabIndex={-1} className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4" aria-label={tr('Pages')}>
        {items.map((it, idx) => (
          <li key={it.key} className="animate-settle rounded-[10px] border border-rule bg-sheet p-2">
            <div className="flex h-44 items-center justify-center overflow-hidden">
              {it.source === 0 ? (
                <div className="flex h-40 w-28 items-center justify-center border border-dashed border-rule text-xs text-ink-2">{tr('Blank')}</div>
              ) : !thumbs[it.source - 1] ? (
                <div role="img" aria-label={tr(`Page ${it.source}`)} className="h-40 w-28 bg-rule/40" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={thumbs[it.source - 1]}
                  alt={tr(`Page ${it.source}`)}
                  className="max-h-40 shadow-sm transition-transform motion-reduce:transition-none"
                  style={{ transform: `rotate(${it.rotate}deg)` }}
                />
              )}
            </div>
            <div className="mt-2 flex items-center justify-between text-ink-2">
              <span className="font-mono text-xs">{idx + 1}</span>
              <span className="flex gap-0.5">
                <Btn label={`Move page ${idx + 1} left`} onClick={() => move(idx, -1)}><ArrowLeft size={14} /></Btn>
                <Btn label={`Move page ${idx + 1} right`} onClick={() => move(idx, 1)}><ArrowRight size={14} /></Btn>
                <Btn label={`Rotate page ${idx + 1}`} onClick={() => update((l) => (l[idx] = { ...it, rotate: (it.rotate + 90) % 360 }, l))}><RotateCw size={14} /></Btn>
                <Btn label={`Duplicate page ${idx + 1}`} onClick={() => update((l) => (l.splice(idx + 1, 0, { ...it, key: nextKey++ }), l))}><Copy size={14} /></Btn>
                <Btn label={`Delete page ${idx + 1}`} danger onClick={() => { update((l) => (l.length > 1 && l.splice(idx, 1), l)); focusSoon(grid.current, '[data-remove]', idx) }}><Trash2 size={14} /></Btn>
              </span>
            </div>
          </li>
        ))}
      </ol>
      <button
        onClick={() => update((l) => [...l, { key: nextKey++, source: 0, rotate: 0 }])}
        className="mt-4 flex items-center gap-2 rounded-full border border-rule px-3 py-1.5 text-sm hover:border-ink-2"
      >
        <FilePlus size={14} /> {tr('Add blank page')}
      </button>
    </div>
  )
}

function Btn({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  const { t: tr } = useT()
  return (
    <button aria-label={tr(label)} title={tr(label)} data-remove={danger} onClick={onClick} className={`rounded p-1.5 hover:text-ink ${danger ? 'hover:text-danger' : ''}`}>
      {children}
    </button>
  )
}
