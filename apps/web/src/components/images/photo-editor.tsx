'use client'

import { FlipHorizontal2, RotateCw, Trash2, Type } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import type { Box } from '@/lib/boxes'
import { focusSoon } from '@/lib/focus'
import { PHOTO_FONT, photo, type PhotoText, type PhotoWork } from '@/lib/image/paint'
import type { Look } from '@/lib/image/pixels'
import { Movable, Nudge } from '../page-stage'
import { PictureStage, usePicture } from './stage'

const LOOKS: { label: string; look: Look }[] = [
  { label: 'Original', look: {} },
  { label: 'Vivid', look: { saturation: 35, contrast: 18, brightness: 4 } },
  { label: 'Warm', look: { warmth: 45, saturation: 8, brightness: 4 } },
  { label: 'Cool', look: { warmth: -40, contrast: 6 } },
  { label: 'Black and white', look: { saturation: -100, contrast: 15 } },
  { label: 'Faded', look: { fade: 70, saturation: -20 } },
]
const SLIDERS: { key: keyof Look; label: string }[] = [
  { key: 'brightness', label: 'Brightness' }, { key: 'contrast', label: 'Contrast' }, { key: 'saturation', label: 'Colour' }, { key: 'warmth', label: 'Warmth' },
]
const STICKERS = ['😀', '😍', '😎', '🎉', '❤️', '⭐', '👍', '🔥']

/** Box around a text. `size` is a share of the picture's width, `aspect` = width / height. */
function measured(text: string, size: number, aspect: number): { w: number; h: number } {
  const ctx = document.createElement('canvas').getContext('2d')!
  ctx.font = PHOTO_FONT.replace('{px}', '100')
  return { w: Math.min(1, (Math.max(20, ctx.measureText(text).width) / 100) * size), h: Math.min(1, size * 1.25 * aspect) }
}

/** Light, colours, text, stickers and a frame. */
export function PhotoEditor({ file, onChange }: { file: File; onChange: (work: PhotoWork) => void }) {
  const { t } = useT()
  const { canvas, error } = usePicture(file, 1100)
  const [work, setWork] = useState<Required<PhotoWork>>({ look: {}, turns: 0, flip: false, frame: 0, frameColor: '#ffffff', texts: [] })
  const [selected, setSelected] = useState<number | null>(null)
  const nextId = useRef(1)
  const settings = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => onChange(work), [work, onChange])
  const draw = useCallback((c: HTMLCanvasElement) => photo(c, work), [work])
  const edit = (change: Partial<PhotoWork>) => setWork((w) => ({ ...w, ...change }))

  const [w, h] = canvas ? (work.turns % 2 ? [canvas.height, canvas.width] : [canvas.width, canvas.height]) : [1, 1]
  const aspect = w / h
  const changeText = (id: number, change: Partial<PhotoText>) =>
    setWork((s) => ({ ...s, texts: s.texts.map((x) => {
      if (x.id !== id) return x
      const next = { ...x, ...change }
      return { ...next, ...measured(next.text, next.size, aspect) }
    }) }))
  const add = (text: string, size: number) => {
    const id = nextId.current++
    const box = measured(text, size, aspect)
    const shift = (work.texts.length % 5) * 0.05
    edit({ texts: [...work.texts, { id, text, size, color: '#ffffff', x: Math.max(0, (1 - box.w) / 2), y: Math.min(1 - box.h, 0.35 + shift), ...box }] })
    setSelected(id)
  }
  const remove = (id: number) => {
    edit({ texts: work.texts.filter((x) => x.id !== id) })
    setSelected(null)
    focusSoon(stage.current)
  }
  const current = work.texts.find((x) => x.id === selected)
  const chip = 'flex items-center gap-1.5 rounded-full border border-rule bg-sheet px-3 py-1.5 hover:border-ink-2'
  // the frame is drawn around the picture: the texts are placed inside it
  const edge = Math.round((Math.min(w, h) * work.frame) / 100)
  const inset = `${(edge / (h + edge * 2)) * 100}% ${(edge / (w + edge * 2)) * 100}%`

  return (
    <div className="space-y-4 text-sm">
      <div role="group" aria-label={t('Looks')} className="flex flex-wrap gap-2">
        {LOOKS.map((l) => {
          const on = JSON.stringify(l.look) === JSON.stringify(work.look)
          return <button key={l.label} type="button" aria-pressed={on} onClick={() => edit({ look: l.look })} className={`rounded-full border px-3 py-1.5 ${on ? 'border-accent bg-accent text-on-accent' : 'border-rule bg-sheet hover:border-ink-2'}`}>{t(l.label)}</button>
        })}
      </div>
      <PictureStage picture={canvas} error={error} draw={draw} label="Your picture">
        <div className="absolute" style={{ inset }}>
          <div ref={stage} data-stage tabIndex={-1} className="absolute inset-0" onPointerDown={() => setSelected(null)}>
            {work.texts.map((x) => (
              <Movable
                key={x.id}
                box={x}
                label={x.text}
                resizable={false}
                selected={x.id === selected}
                onSelect={() => setSelected(x.id)}
                onChange={(b: Box) => changeText(x.id, { x: b.x, y: b.y })}
                onDelete={() => remove(x.id)}
                onOpen={() => focusSoon(settings.current, 'input')}
              />
            ))}
          </div>
        </div>
      </PictureStage>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={chip} onClick={() => add(t('Your text'), 0.08)}><Type aria-hidden size={14} /> {t('Text')}</button>
        {STICKERS.map((s) => <button key={s} type="button" aria-label={t('Add {name}', { name: s })} onClick={() => add(s, 0.14)} className="rounded-full px-1.5 text-2xl transition-transform hover:scale-125">{s}</button>)}
        <button type="button" className={`${chip} ml-auto`} onClick={() => edit({ turns: (work.turns + 1) % 4, texts: work.texts.map((x) => ({ ...x, ...measured(x.text, x.size, 1 / aspect) })) })}><RotateCw aria-hidden size={14} /> {t('Turn')}</button>
        <button type="button" aria-pressed={work.flip} className={chip} onClick={() => edit({ flip: !work.flip })}><FlipHorizontal2 aria-hidden size={14} /> {t('Mirror')}</button>
      </div>
      {current && (
        <div ref={settings} role="group" aria-label={t('Text')} className="panel animate-settle flex flex-wrap items-center gap-3 p-3">
          <input aria-label={t('Text')} maxLength={120} value={current.text} onChange={(e) => changeText(current.id, { text: e.target.value })} className="min-w-40 flex-1 rounded-xl border border-rule bg-paper px-3 py-2" />
          <label className="flex items-center gap-2">{t('Size')} <input type="range" min={0.03} max={0.4} step={0.01} value={current.size} onChange={(e) => changeText(current.id, { size: Number(e.target.value) })} /></label>
          <label className="flex items-center gap-2">{t('Colour')} <input type="color" value={current.color} onChange={(e) => changeText(current.id, { color: e.target.value })} className="h-8 w-10" /></label>
          <Nudge box={current} resizable={false} onChange={(b) => changeText(current.id, { x: b.x, y: b.y })} />
          <button type="button" onClick={() => remove(current.id)} className="flex items-center gap-1 text-danger"><Trash2 aria-hidden size={14} /> {t('Remove')}</button>
        </div>
      )}
      <div className="panel grid gap-x-8 gap-y-3 p-5 sm:grid-cols-2">
        {SLIDERS.map((s) => (
          <label key={s.key} className="block">
            <span className="flex justify-between font-medium">{t(s.label)} <span className="tabular-nums font-normal text-ink-2">{work.look[s.key] ?? 0}</span></span>
            <input type="range" min={-100} max={100} value={work.look[s.key] ?? 0} onChange={(e) => edit({ look: { ...work.look, [s.key]: Number(e.target.value) } })} className="w-full" />
          </label>
        ))}
        <label className="block">
          <span className="flex justify-between font-medium">{t('Frame')} <span className="tabular-nums font-normal text-ink-2">{work.frame}</span></span>
          <input type="range" min={0} max={20} value={work.frame} onChange={(e) => edit({ frame: Number(e.target.value) })} className="w-full" />
        </label>
        <label className="flex items-center justify-between font-medium">{t('Colour of the frame')} <input type="color" value={work.frameColor} onChange={(e) => edit({ frameColor: e.target.value })} className="h-9 w-14 rounded-lg border border-rule bg-sheet p-1" /></label>
      </div>
    </div>
  )
}
