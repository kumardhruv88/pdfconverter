'use client'

import { Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'

type Props = { onFiles: (files: File[]) => void; accept?: string; multiple?: boolean; compact?: boolean }

/** Drop, browse or paste. It's a real button, so it works with keyboard and screen readers. */
export function DropZone({ onFiles, accept, multiple = true, compact = false }: Props) {
  const { t } = useT()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const take = useCallback(
    (list: FileList | null | undefined) => {
      const files = Array.from(list ?? [])
      if (files.length) onFiles(multiple ? files : files.slice(0, 1))
    },
    [onFiles, multiple],
  )

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => take(e.clipboardData?.files)
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [take])

  return (
    <button
      type="button"
      onClick={() => input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        take(e.dataTransfer.files)
      }}
      className={`flex w-full items-center justify-center gap-3 rounded-[10px] border border-dashed bg-sheet text-ink-2 transition-colors ${
        over ? 'border-accent text-ink' : 'border-rule hover:border-ink-2'
      } ${compact ? 'py-5' : 'py-14'}`}
    >
      <Upload aria-hidden size={18} />
      <span>
        <span className="text-ink">{t('Drop files')}</span> · {t('browse')} · {t('paste')}
      </span>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
    </button>
  )
}
