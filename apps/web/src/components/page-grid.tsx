'use client'

import { ArrowLeft, ArrowRight, Copy, FilePlus, FileStack, RotateCw, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { focusSoon } from '@/lib/focus'
import { renderThumbnails } from '@/lib/pdfjs'

type PageItem = { key: number; file: File | null; source: number; rotate: number } // source: 1-based page; file null = blank page

type Props = {
  files: File[]
  onChange: (order: number[], rotations: number[], sources: number[]) => void
  onLocked: (file: File) => void
  onAdd: (files: File[]) => void
}

let nextKey = 1
/** A colour per document, so that mixed pages can be told apart. The number says the same. */
const MARKS = ['#2f49f5', '#a31c46', '#0b6846', '#775000', '#5638c2', '#0a6165']

/** Organize PDF: drag pages, or use the buttons. Pages of several files share one grid. */
export function PageGrid({ files, onChange, onLocked, onAdd }: Props) {
  const { t: tr } = useT()
  const [thumbs, setThumbs] = useState(new Map<File, string[]>())
  const [items, setItems] = useState<PageItem[]>([])
  const [errors, setErrors] = useState(new Map<File, string>())
  const [dragged, setDragged] = useState<number | null>(null)
  const [spoken, setSpoken] = useState('')
  const grid = useRef<HTMLOListElement>(null)
  const opened = useRef(new Map<File, { stop: boolean }>())

  // open new files, forget removed ones; the arrangement of the others stays
  useEffect(() => {
    const running = opened.current
    for (const [file, state] of running) {
      if (files.includes(file)) continue
      state.stop = true
      running.delete(file)
      setItems((l) => l.filter((it) => it.file !== file))
    }
    for (const file of files) {
      if (running.has(file)) continue
      const state = { stop: false }
      running.set(file, state)
      renderThumbnails(file, 180, {
        count: (n) => setItems((l) => [...l, ...Array.from({ length: n }, (_, i) => ({ key: nextKey++, file, source: i + 1, rotate: 0 }))]),
        page: (i, url) => setThumbs((t) => new Map(t).set(file, Object.assign([...(t.get(file) ?? [])], { [i]: url }))),
        stopped: () => state.stop,
      }).catch((e: { code?: string }) => {
        if (state.stop) return
        if (e.code === 'PDF_ENCRYPTED') onLocked(file)
        setErrors((l) => new Map(l).set(file, e.code === 'PDF_ENCRYPTED' ? 'Unlock this PDF to see its pages.' : 'Could not read this PDF.'))
      })
    }
  }, [files, onLocked])
  useEffect(() => {
    const running = opened.current
    return () => {
      running.forEach((s) => (s.stop = true))
      running.clear()
      setItems([])
    }
  }, [])

  useEffect(() => {
    onChange(items.map((i) => i.source), items.map((i) => i.rotate), items.map((i) => Math.max(0, i.file ? files.indexOf(i.file) : 0)))
  }, [items, files, onChange])

  const update = (fn: (list: PageItem[]) => PageItem[]) => setItems((list) => fn([...list]))
  const place = (key: number, to: number) =>
    update((l) => {
      const [it] = l.splice(l.findIndex((x) => x.key === key), 1)
      l.splice(to, 0, it!)
      return l
    })
  const move = (idx: number, d: -1 | 1) => {
    const j = idx + d
    if (j < 0 || j >= items.length) return
    place(items[idx]!.key, j)
    const { source } = items[idx]!
    setSpoken(`${tr(source ? `Page ${source}` : 'Blank')}: ${j + 1} / ${items.length}`)
  }

  const failed = files.filter((f) => errors.has(f))
  return (
    <div className="space-y-4">
      <p role="status" className="sr-only">{spoken}</p>
      {failed.map((f) => <p key={f.name} role="alert" className="text-danger">{files.length > 1 ? `${f.name}: ` : ''}{tr(errors.get(f)!)}</p>)}
      {!items.length && !failed.length && <p className="text-sm text-ink-2">{tr('Rendering pages…')}</p>}
      {items.length > 0 && <p className="text-sm text-ink-2">{tr('Drag the pages into order, or use the arrows.')}</p>}
      <ol ref={grid} tabIndex={-1} className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4" aria-label={tr('Pages')}>
        {items.map((it, idx) => {
          const thumb = it.file && thumbs.get(it.file)?.[it.source - 1]
          const n = it.file ? files.indexOf(it.file) : -1
          return (
            <li
              key={it.key}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', '') // Firefox needs some data
                setDragged(it.key)
              }}
              onDragEnter={() => dragged !== null && dragged !== it.key && place(dragged, idx)}
              onDragOver={(e) => dragged !== null && e.preventDefault()}
              onDrop={(e) => e.preventDefault()}
              onDragEnd={() => setDragged(null)}
              className={`panel animate-settle cursor-grab p-2 transition duration-200 active:cursor-grabbing ${dragged === it.key ? 'scale-95 border-accent opacity-50' : 'hover:shadow-lift'}`}
            >
              <div className="relative flex h-44 items-center justify-center overflow-hidden rounded-xl bg-paper">
                {!it.file ? (
                  <div className="flex h-40 w-28 items-center justify-center border border-dashed border-rule bg-sheet text-xs text-ink-2">{tr('Blank')}</div>
                ) : !thumb ? (
                  <div role="img" aria-label={tr(`Page ${it.source}`)} className="h-40 w-28 animate-pulse bg-rule/60 motion-reduce:animate-none" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumb} alt={tr(`Page ${it.source}`)} draggable={false} className="max-h-40 shadow-sheet transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `rotate(${it.rotate}deg)` }} />
                )}
                {files.length > 1 && n >= 0 && (
                  <span title={it.file!.name} className="absolute left-1.5 top-1.5 grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-semibold text-on-accent" style={{ background: MARKS[n % MARKS.length] }}>{n + 1}</span>
                )}
              </div>
              <div className="mt-2 flex items-center justify-between text-ink-2">
                <span className="text-xs tabular-nums">{idx + 1}</span>
                <span className="flex">
                  <Btn label={`Move page ${idx + 1} left`} onClick={() => move(idx, -1)}><ArrowLeft size={14} /></Btn>
                  <Btn label={`Move page ${idx + 1} right`} onClick={() => move(idx, 1)}><ArrowRight size={14} /></Btn>
                  <Btn label={`Rotate page ${idx + 1}`} onClick={() => update((l) => ((l[idx] = { ...it, rotate: (it.rotate + 90) % 360 }), l))}><RotateCw size={14} /></Btn>
                  <Btn label={`Duplicate page ${idx + 1}`} onClick={() => update((l) => (l.splice(idx + 1, 0, { ...it, key: nextKey++ }), l))}><Copy size={14} /></Btn>
                  <Btn label={`Delete page ${idx + 1}`} danger onClick={() => { update((l) => (l.length > 1 && l.splice(idx, 1), l)); focusSoon(grid.current, '[data-remove]', idx) }}><Trash2 size={14} /></Btn>
                </span>
              </div>
            </li>
          )
        })}
      </ol>
      <div className="flex flex-wrap gap-2 text-sm">
        <label className="flex items-center gap-2 rounded-full border border-rule bg-sheet px-3 py-1.5 focus-within:outline focus-within:outline-2 focus-within:outline-accent hover:border-ink-2">
          <FileStack aria-hidden size={14} /> {tr('Add pages from another PDF')}
          <input
            type="file"
            accept=".pdf"
            multiple
            className="sr-only"
            onChange={(e) => {
              onAdd(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
        </label>
        <button type="button" onClick={() => update((l) => [...l, { key: nextKey++, file: null, source: 0, rotate: 0 }])} className="flex items-center gap-2 rounded-full border border-rule bg-sheet px-3 py-1.5 hover:border-ink-2">
          <FilePlus aria-hidden size={14} /> {tr('Add blank page')}
        </button>
      </div>
    </div>
  )
}

function Btn({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  const { t: tr } = useT()
  return (
    <button type="button" aria-label={tr(label)} title={tr(label)} data-remove={danger} onClick={onClick} className={`rounded p-1.5 hover:bg-paper ${danger ? 'hover:text-danger' : 'hover:text-ink'}`}>
      {children}
    </button>
  )
}
