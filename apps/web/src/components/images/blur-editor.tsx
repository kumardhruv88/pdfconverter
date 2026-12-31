'use client'

import { ScanFace, Undo2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { boxBetween, MIN_SIDE, type Box } from '@/lib/boxes'
import { ERRORS } from '@/lib/errors'
import { focusSoon } from '@/lib/focus'
import { hide } from '@/lib/image/paint'
import { findFaces } from '@/lib/image/vision'
import { Movable, Nudge, pointIn } from '../page-stage'
import { PictureStage, usePicture } from './stage'

type Item = Box & { id: number }

/** Marks faces by itself. The person checks them, and draws boxes over anything else. */
export function BlurEditor({ file, look, onChange }: { file: File; look: 'blur' | 'pixels'; onChange: (work: { boxes: Box[] }) => void }) {
  const { t } = useT()
  const { canvas, error } = usePicture(file, 1800)
  const [boxes, setBoxes] = useState<Item[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [draft, setDraft] = useState<{ from: [number, number]; to: [number, number] } | null>(null)
  const [status, setStatus] = useState('')
  const [count, setCount] = useState(0)
  const [failed, setFailed] = useState('')
  const nextId = useRef(1)
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => onChange({ boxes: boxes.map(({ x, y, w, h }) => ({ x, y, w, h })) }), [boxes, onChange])

  const add = (found: Box[]) => setBoxes((l) => [...l, ...found.map((b) => ({ ...b, id: nextId.current++ }))])
  const change = (id: number, b: Box) => setBoxes((l) => l.map((o) => (o.id === id ? { ...b, id } : o)))
  const remove = (id: number) => {
    setBoxes((l) => l.filter((b) => b.id !== id))
    focusSoon(stage.current)
  }
  useEffect(() => {
    if (!canvas) return
    let gone = false
    setFailed('')
    setStatus('Looking for faces…')
    findFaces(canvas).then(
      (found) => {
        if (gone) return
        add(found)
        setCount(found.length)
        setStatus(found.length ? 'Faces found: {n}. Check them, and drag over anything that is missing.' : 'No faces found. Drag over what you want to hide.')
      },
      () => {
        if (gone) return
        setStatus('')
        setFailed(ERRORS.MODEL_FAILED!)
      },
    )
    return () => {
      gone = true
    }
  }, [canvas])

  const draw = useCallback((c: HTMLCanvasElement) => hide(c, { boxes, look }), [boxes, look])
  const current = boxes.find((b) => b.id === selected)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button type="button" onClick={() => add([{ x: 0.4, y: 0.4, w: 0.2, h: 0.2 }])} className="rounded-full border border-rule bg-sheet px-3 py-1.5 hover:border-ink-2">{t('Add a box')}</button>
        <button type="button" disabled={!boxes.length} onClick={() => setBoxes((l) => l.slice(0, -1))} className="flex items-center gap-1.5 rounded-full border border-rule bg-sheet px-3 py-1.5 hover:border-ink-2 disabled:opacity-40"><Undo2 aria-hidden size={14} /> {t('Undo last')}</button>
        {current && <Nudge box={current} onChange={(b) => change(current.id, b)} />}
      </div>
      <p role="status" className="flex items-center gap-2 text-sm text-ink-2">{status && <><ScanFace aria-hidden size={16} className="shrink-0 text-stock-ink" /> {t(status, { n: count })}</>}</p>
      {failed && <p role="alert" className="text-sm text-danger">{t(failed)}</p>}
      <PictureStage picture={canvas} error={error} draw={draw} label="Your picture">
        <div
          ref={stage}
          data-stage
          tabIndex={-1}
          className="absolute inset-0 cursor-crosshair [touch-action:pan-y_pinch-zoom]"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            const p = pointIn(e.currentTarget, e)
            setDraft({ from: p, to: p })
          }}
          onPointerMove={(e) => draft && setDraft({ ...draft, to: pointIn(e.currentTarget, e) })}
          onPointerUp={() => {
            const b = draft && boxBetween(draft.from, draft.to)
            if (b && b.w >= MIN_SIDE && b.h >= MIN_SIDE) add([b])
            setDraft(null)
          }}
          onPointerCancel={() => setDraft(null)}
        >
          {boxes.map((b) => (
            <Movable key={b.id} box={b} label={t('Area to hide')} selected={b.id === selected} className="border-2 border-white/80" onSelect={() => setSelected(b.id)} onChange={(n) => change(b.id, n)} onDelete={() => remove(b.id)}>
              <button type="button" aria-label={t('Remove this box')} onPointerDown={(e) => e.stopPropagation()} onClick={() => remove(b.id)} className="absolute -right-3 -top-3 rounded-full bg-danger p-1 text-on-accent">
                <X aria-hidden size={12} />
              </button>
            </Movable>
          ))}
          {draft && (() => {
            const b = boxBetween(draft.from, draft.to)
            return <div aria-hidden className="absolute border-2 border-white bg-accent/30" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />
          })()}
        </div>
      </PictureStage>
    </div>
  )
}
