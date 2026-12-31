'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useT } from '@/i18n'
import { ERRORS } from '@/lib/errors'
import { openPicture } from '@/lib/image/canvas'

/** The picture in a size that is quick to work with. */
export function usePicture(file: File | undefined, longest = 1400) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let gone = false
    setCanvas(null)
    setError('')
    if (!file) return
    openPicture(file, longest).then(
      (c) => !gone && setCanvas(c),
      (e: { code?: string }) => !gone && setError(ERRORS[e.code ?? ''] ?? ERRORS.IMAGE_UNREADABLE!),
    )
    return () => {
      gone = true
    }
  }, [file, longest])
  return { canvas, error }
}

export function copyOf(c: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = c.width
  out.height = c.height
  out.getContext('2d', { willReadFrequently: true })!.drawImage(c, 0, 0)
  return out
}

/** Shows a canvas, with something interactive on top. Draws at most once per frame. */
export function PictureStage({ picture, error, draw, label, children, checks }: {
  picture: HTMLCanvasElement | null
  error?: string
  draw?: (copy: HTMLCanvasElement) => HTMLCanvasElement
  label: string
  children?: ReactNode
  checks?: boolean
}) {
  const { t } = useT()
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!picture) return
    const frame = requestAnimationFrame(() => {
      const target = canvas.current
      if (!target) return
      const shown = draw ? draw(copyOf(picture)) : picture
      target.width = shown.width
      target.height = shown.height
      target.getContext('2d')!.drawImage(shown, 0, 0)
    })
    return () => cancelAnimationFrame(frame)
  }, [picture, draw])

  if (error) return <p role="alert" className="text-danger">{t(error)}</p>
  if (!picture) return <p className="text-sm text-ink-2">{t('Opening the picture…')}</p>
  return (
    <div className="grid place-items-center rounded-[1.25rem] bg-stock/45 p-3 sm:p-6">
      <div className={`relative w-fit shadow-lift ${checks ? 'checks' : ''}`}>
        <canvas ref={canvas} role="img" aria-label={t(label)} className="block h-auto max-h-[70vh] w-auto max-w-full" />
        {children}
      </div>
    </div>
  )
}
