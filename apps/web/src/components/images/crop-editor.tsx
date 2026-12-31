'use client'

import { useEffect, useState } from 'react'
import { useT } from '@/i18n'
import type { Box } from '@/lib/boxes'
import { Movable, Nudge } from '../page-stage'
import { PictureStage, usePicture } from './stage'

const SHAPES = [
  { label: 'Free', ratio: 0 }, { label: 'Square', ratio: 1 }, { label: '4:3', ratio: 4 / 3 }, { label: '3:4', ratio: 3 / 4 },
  { label: '16:9', ratio: 16 / 9 }, { label: '9:16', ratio: 9 / 16 },
]

/** The largest box of a shape in the middle of the picture. `ratio` in pixels, `aspect` = width / height of the picture. */
export function middle(ratio: number, aspect: number): Box {
  const r = ratio / aspect // the same shape in fractions of the picture
  const [w, h] = r > 1 ? [0.9, 0.9 / r] : [0.9 * r, 0.9]
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h }
}

export function CropImageEditor({ file, onChange }: { file: File; onChange: (work: { box: Box }) => void }) {
  const { t } = useT()
  const { canvas, error } = usePicture(file)
  const [ratio, setRatio] = useState(0)
  const [box, setBox] = useState<Box>({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 })
  useEffect(() => onChange({ box }), [box, onChange])
  const aspect = canvas ? canvas.width / canvas.height : 1
  const fixed = ratio ? ratio / aspect : undefined

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <div role="group" aria-label={t('Shape')} className="flex flex-wrap gap-2">
          {SHAPES.map((s) => (
            <button
              key={s.label}
              type="button"
              aria-pressed={ratio === s.ratio}
              onClick={() => {
                setRatio(s.ratio)
                if (s.ratio) setBox(middle(s.ratio, aspect))
              }}
              className={`rounded-full border px-3 py-1.5 ${ratio === s.ratio ? 'border-accent bg-accent text-on-accent' : 'border-rule bg-sheet hover:border-ink-2'}`}
            >
              {t(s.label)}
            </button>
          ))}
        </div>
        <Nudge box={box} ratio={fixed} onChange={setBox} />
      </div>
      <PictureStage picture={canvas} error={error} label="Your picture">
        <div data-stage className="absolute inset-0 overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%`, boxShadow: '0 0 0 9999px rgb(26 33 81 / 0.55)' }} />
          <Movable scrolls box={box} ratio={fixed} label={t('Area to keep')} selected onChange={setBox}>
            <span aria-hidden className="absolute inset-0 grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }, (_, i) => <span key={i} className="border border-white/40" />)}
            </span>
          </Movable>
        </div>
      </PictureStage>
    </div>
  )
}
