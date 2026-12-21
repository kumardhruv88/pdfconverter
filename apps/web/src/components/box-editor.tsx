'use client'

import { Scan, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { boxBetween, MIN_SIDE, type Box } from '@/lib/boxes'
import { focusSoon } from '@/lib/focus'
import { Movable, Nudge, PageStage, pointIn } from './page-stage'

type Common = { file: File; onLocked: (file: File) => void }

const START: Box = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 }
const chip = 'flex items-center gap-2 rounded-full border border-rule px-3 py-1.5 hover:border-ink-2'
const place = (b: Box) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` })

/** Crop: one area to keep. The page range in the options decides which pages get it. */
export function CropEditor({ file, onLocked, onChange }: Common & { onChange: (box: Box) => void }) {
  const { t: tr } = useT()
  const [box, setBox] = useState(START)
  const [note, setNote] = useState('')
  useEffect(() => onChange(box), [box, onChange])

  return (
    <PageStage
      file={file}
      onLocked={onLocked}
      toolbar={({ preview, page }) => (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button
            className={chip}
            onClick={async () => {
              const found = await preview.contentBox(page)
              if (found) setBox(found)
              setNote(found ? '' : 'This page is blank.')
            }}
          >
            <Scan aria-hidden size={14} /> {tr('Detect margins')}
          </button>
          <button className={chip} onClick={() => setBox({ x: 0, y: 0, w: 1, h: 1 })}>{tr('Whole page')}</button>
          <Nudge box={box} onChange={setBox} />
          <span className="text-ink-2" aria-live="polite">{tr(note)}</span>
          <p className="basis-full text-xs text-ink-2">
            {tr('Cropping hides the edges but keeps them in the file. To remove private content for good, use Redact.')}
          </p>
        </div>
      )}
    >
      {() => (
        <div data-stage className="absolute inset-0">
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute" style={{ ...place(box), boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.45)' }} />
          </div>
          <Movable scrolls box={box} label={tr('Area to keep')} selected onChange={setBox} />
        </div>
      )}
    </PageStage>
  )
}

export type PageBox = Box & { page: number }

/** Redact: draw as many boxes as needed on any page. */
export function RedactEditor({ file, onLocked, onChange }: Common & { onChange: (boxes: PageBox[]) => void }) {
  const { t: tr } = useT()
  const [boxes, setBoxes] = useState<(PageBox & { id: number })[]>([])
  const [draft, setDraft] = useState<{ from: [number, number]; to: [number, number] } | null>(null)
  useEffect(() => onChange(boxes.map(({ id: _id, ...b }) => b)), [boxes, onChange])

  const add = (b: PageBox) => setBoxes((l) => [...l, { ...b, id: (l.at(-1)?.id ?? 0) + 1 }])
  const [selected, setSelected] = useState<number | null>(null)
  const current = boxes.find((b) => b.id === selected)
  const stage = useRef<HTMLDivElement>(null)
  const change = (id: number, n: Box) => setBoxes((l) => l.map((o) => (o.id === id ? { ...o, x: n.x, y: n.y, w: n.w, h: n.h } : o)))
  const remove = (id: number) => {
    setBoxes((l) => l.filter((b) => b.id !== id))
    focusSoon(stage.current)
  }

  return (
    <PageStage
      file={file}
      onLocked={onLocked}
      toolbar={({ page }) => (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button className={chip} onClick={() => add({ page, x: 0.35, y: 0.45, w: 0.3, h: 0.05 })}>{tr('Add a box')}</button>
          <span className="text-ink-2">
            {tr('Drag on the page to black out an area. Words to remove go in the options.')} {boxes.length > 0 && tr('Marked: {n}.', { n: boxes.length })}
          </span>
          {current?.page === page && <Nudge box={current} onChange={(b) => change(current.id, b)} />}
        </div>
      )}
    >
      {({ page }) => (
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
            if (b && b.w >= MIN_SIDE / 2 && b.h >= MIN_SIDE / 2) add({ page, ...b })
            setDraft(null)
          }}
          onPointerCancel={() => setDraft(null)}
        >
          {boxes.filter((b) => b.page === page).map((b) => (
            <Movable
              key={b.id}
              box={b}
              label={tr('Area to black out')}
              className="bg-black/70"
              selected={b.id === selected}
              onSelect={() => setSelected(b.id)}
              onChange={(n) => change(b.id, n)}
              onDelete={() => remove(b.id)}
            >
              <button
                aria-label={tr('Remove this box')}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => remove(b.id)}
                className="absolute -right-2 -top-2 rounded-full bg-danger p-1.5 text-on-accent"
              >
                <X size={12} />
              </button>
            </Movable>
          ))}
          {draft && <div aria-hidden className="absolute bg-black/50" style={place(boxBetween(draft.from, draft.to))} />}
        </div>
      )}
    </PageStage>
  )
}
