'use client'

import { Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'

type Props = {
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  compact?: boolean
  /** The blue front of the pocket on the home page. */
  pocket?: boolean
  onOver?: (over: boolean) => void
}

const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'))

/** Drop anywhere on the page, browse or paste. It's a real button, so it works with keyboard and screen readers. */
export function DropZone({ onFiles, accept, multiple = true, compact = false, pocket = false, onOver }: Props) {
  const { t } = useT()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const take = (list: FileList | null | undefined) => {
    const files = Array.from(list ?? [])
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  }
  // the listeners stay while the page changes around them
  const latest = useRef({ take, onOver })
  useEffect(() => {
    latest.current = { take, onOver }
  })

  useEffect(() => {
    const show = (on: boolean) => {
      setOver(on)
      latest.current.onOver?.(on)
    }
    const onPaste = (e: ClipboardEvent) => latest.current.take(e.clipboardData?.files)
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault() // otherwise the browser opens the file and leaves the page
      show(true)
    }
    const onDragLeave = (e: DragEvent) => {
      if (!e.relatedTarget) show(false) // left the window
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      show(false)
      latest.current.take(e.dataTransfer?.files)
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

  const look = pocket
    ? `flex-col gap-2 rounded-[1.75rem] px-6 py-10 text-on-accent shadow-lift sm:py-12 ${over ? 'bg-accent-strong' : 'bg-accent'}`
    : `gap-x-5 gap-y-3 rounded-[1.25rem] border-2 border-dashed px-5 ${over ? 'border-stock-ink bg-stock' : 'border-stock-ink/35 bg-stock/45 hover:border-stock-ink hover:bg-stock/70'} ${compact ? 'py-5' : 'flex-col py-16'}`

  return (
    <button type="button" onClick={() => input.current?.click()} className={`group flex w-full flex-wrap items-center justify-center text-center ${look}`}>
      {!pocket && (
        <span className={`grid shrink-0 place-items-center rounded-2xl bg-sheet text-stock-ink shadow-sheet ${compact ? 'h-10 w-10' : 'h-14 w-14'}`}>
          <Upload aria-hidden size={compact ? 18 : 24} strokeWidth={1.75} />
        </span>
      )}
      <span className={`font-display leading-tight ${pocket ? 'text-3xl sm:text-4xl' : compact ? 'text-lg' : 'text-2xl'}`}>{over ? t('Let go to add') : t('Drop files here')}</span>
      <span className={pocket ? 'text-on-accent-2' : 'text-sm text-ink-2'}>{t('or paste them')}</span>
      <span
        className={`rounded-full font-medium ${
          pocket ? 'mt-4 bg-sheet px-7 py-3 text-lg text-accent group-hover:bg-on-accent-2' : compact ? 'bg-sheet px-4 py-1.5 text-sm text-stock-ink shadow-sheet' : 'mt-1 bg-accent px-6 py-2.5 text-on-accent group-hover:bg-accent-strong'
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
