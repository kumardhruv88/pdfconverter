'use client'

import { Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'

type Props = {
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  compact?: boolean
  /** A white bar, on the home page. */
  bar?: boolean
}

const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'))

/** Drop anywhere on the page, browse or paste. It's a real button, so it works with keyboard and screen readers. */
export function DropZone({ onFiles, accept, multiple = true, compact = false, bar = false }: Props) {
  const { t } = useT()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const take = (list: FileList | null | undefined) => {
    const files = Array.from(list ?? [])
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  }
  // the listeners stay while the page changes around them
  const latest = useRef(take)
  useEffect(() => {
    latest.current = take
  })

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => latest.current(e.clipboardData?.files)
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault() // otherwise the browser opens the file and leaves the page
      setOver(true)
    }
    const onDragLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false) // left the window
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setOver(false)
      latest.current(e.dataTransfer?.files)
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  const row = bar || compact
  const look = bar
    ? `justify-between border-2 border-dashed p-4 text-left shadow-lift ${over ? 'scale-[1.02] border-accent bg-stock' : 'border-accent/35 bg-sheet hover:border-accent'}`
    : `justify-center border-2 border-dashed px-5 text-center ${over ? 'border-stock-ink bg-stock' : 'border-stock-ink/35 bg-stock/45 hover:border-stock-ink hover:bg-stock/70'} ${compact ? 'py-5' : 'flex-col py-12'}`

  return (
    <button type="button" onClick={() => input.current?.click()} className={`group flex w-full flex-wrap items-center gap-x-4 gap-y-3 rounded-[1.25rem] ${look}`}>
      <span className={`grid shrink-0 place-items-center rounded-2xl text-stock-ink ${bar ? 'h-12 w-12 bg-stock' : `bg-sheet shadow-sheet ${compact ? 'h-10 w-10' : 'h-14 w-14'}`}`}>
        <Upload aria-hidden size={row ? 20 : 24} strokeWidth={1.75} className="transition-transform duration-300 group-hover:-translate-y-0.5" />
      </span>
      <span className={bar ? 'min-w-0 flex-1' : 'contents'}>
        <span className={`block font-display leading-tight ${row ? 'text-xl' : 'text-2xl'}`}>{over ? t('Let go to add') : t('Drop files here')}</span>
        <span className="block text-sm text-ink-2">{t('or paste them')}</span>
      </span>
      <span
        className={`rounded-full font-medium ${
          compact ? 'bg-sheet px-4 py-1.5 text-sm text-stock-ink shadow-sheet' : 'bg-accent px-6 py-2.5 text-on-accent group-hover:bg-accent-strong'
        }`}
      >
        {t('Choose files')}
      </span>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
    </button>
  )
}
