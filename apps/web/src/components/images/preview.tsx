'use client'

import { ImagePlus, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/i18n'
import { PAINT } from '@/lib/image/run'
import { openPicture } from '@/lib/image/canvas'
import { PictureStage, usePicture } from './stage'

export const PREVIEWED = new Set(['watermark-image', 'meme', 'rotate-image'])

/** The first picture with the options applied, while they are being changed. */
export function LivePreview({ id, file, options }: { id: string; file: File; options: Record<string, unknown> }) {
  const { canvas, error } = usePicture(file, 1000)
  const logoFile = options.logo as File | undefined
  const [logo, setLogo] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    let gone = false
    setLogo(null)
    if (logoFile) openPicture(logoFile, 1000).then((c) => !gone && setLogo(c), () => {})
    return () => {
      gone = true
    }
  }, [logoFile])
  const draw = useCallback((c: HTMLCanvasElement) => PAINT[id]!(c, { ...options, logo: logo ?? undefined }), [id, options, logo])
  return <PictureStage picture={canvas} error={error} draw={draw} label="Preview" />
}

/** A logo instead of the text of a watermark. */
export function LogoPicker({ logo, onChange }: { logo?: File; onChange: (logo?: File) => void }) {
  const { t } = useT()
  if (logo) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-paper px-3 py-2 text-sm">
        <span className="min-w-0 flex-1 truncate">{logo.name}</span>
        <button type="button" aria-label={t('Remove {name}', { name: logo.name })} onClick={() => onChange(undefined)} className="p-1 text-ink-2 hover:text-danger"><X aria-hidden size={16} /></button>
      </p>
    )
  }
  return (
    <label className="flex items-center justify-center gap-2 rounded-full border border-rule px-4 py-2 text-sm font-medium focus-within:outline focus-within:outline-2 focus-within:outline-accent hover:border-ink-2">
      <ImagePlus aria-hidden size={16} /> {t('Use a logo instead of text')}
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          onChange(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </label>
  )
}
