'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useT } from '@/i18n'
import { isConvex, WHOLE, type Point, type Quad } from '@/lib/page-quad'
import { detectPage, photoCanvas } from '@/lib/photo'
import { pointIn } from './page-stage'

const NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left']
const ARROWS: Record<string, Point> = { ArrowLeft: [-0.005, 0], ArrowRight: [0.005, 0], ArrowUp: [0, -0.005], ArrowDown: [0, 0.005] }
const clamp = (v: number) => Math.min(1, Math.max(0, v))

type Page = { url: string; ratio: number; corners: Quad; found: boolean }

/** The photographed pages with the sheet's corners, found automatically and movable by hand. */
export function ScanPages({ files, onChange }: { files: File[]; onChange: (corners: (Quad | null)[]) => void }) {
  const { t: tr } = useT()
  const [pages, setPages] = useState<Map<File, Page | 'failed'>>(new Map())
  const started = useRef(new WeakSet<File>())

  useEffect(() => {
    let line = Promise.resolve() // one at a time: phone photos are big
    for (const file of files) {
      if (started.current.has(file)) continue
      started.current.add(file)
      line = line.then(async () => {
        let page: Page | 'failed' = 'failed'
        try {
          const canvas = await photoCanvas(file, 600)
          const quad = detectPage(canvas)
          page = { url: canvas.toDataURL('image/jpeg', 0.7), ratio: canvas.width / canvas.height, corners: quad ?? WHOLE, found: quad !== null }
        } catch {
          // shown as unreadable below
        }
        setPages((m) => new Map(m).set(file, page))
      })
    }
  }, [files])

  useEffect(() => {
    onChange(
      files.map((f) => {
        const p = pages.get(f)
        return p && p !== 'failed' && p.corners !== WHOLE ? p.corners : null
      }),
    )
  }, [files, pages, onChange])

  const set = (file: File, corners: Quad) =>
    setPages((m) => {
      const p = m.get(file)
      return p && p !== 'failed' ? new Map(m).set(file, { ...p, corners }) : m
    })

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {files.map((f, i) => {
        const p = pages.get(f)
        return (
          <li key={i} className="space-y-2 rounded-[10px] border border-rule bg-sheet p-3 text-sm">
            <p className="font-medium">{tr(`Page ${i + 1}`)}</p>
            {!p && <p className="text-ink-2">{tr('Looking for the sheet…')}</p>}
            {p === 'failed' && <p role="alert" className="text-danger">{tr('This picture can’t be read. Remove it, or save it as JPG first.')}</p>}
            {p && p !== 'failed' && (
              <>
                <CornerEditor page={p} number={i + 1} onChange={(c) => set(f, c)} />
                <p className="text-xs text-ink-2">
                  {p.corners === WHOLE ? tr('Using the whole picture.') : p.found ? tr('Sheet found. Drag the corners if they are off, or tap one and then its right place.') : ''}{' '}
                  {p.corners !== WHOLE ? (
                    <button className="underline" onClick={() => set(f, WHOLE)}>{tr('Use the whole picture')}</button>
                  ) : (
                    <button className="underline" onClick={() => set(f, [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]])}>{tr('Set the corners')}</button>
                  )}
                </p>
              </>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function CornerEditor({ page, number, onChange }: { page: Page; number: number; onChange: (corners: Quad) => void }) {
  const { t: tr } = useT()
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<number | null>(null)
  const [picked, setPicked] = useState<number | null>(null) // tapped: the next tap on the picture puts it there
  const { corners } = page

  const move = (i: number, to: Point) => {
    const next = corners.map((c, k) => (k === i ? [clamp(to[0]), clamp(to[1])] : c)) as Quad
    if (isConvex(next)) onChange(next) // crossed corners would fold the page
  }
  const onMove = (e: PointerEvent) => {
    if (drag.current !== null && frame.current) move(drag.current, pointIn(frame.current, e))
  }
  const onKey = (i: number) => (e: KeyboardEvent) => {
    const d = ARROWS[e.key]
    if (!d) return
    e.preventDefault()
    const k = e.shiftKey ? 5 : 1
    move(i, [corners[i]![0] + d[0] * k, corners[i]![1] + d[1] * k])
  }
  const stop = () => {
    drag.current = null
  }

  return (
    <div
      ref={frame}
      className="relative select-none"
      style={{ aspectRatio: page.ratio }}
      onClick={(e) => picked !== null && move(picked, pointIn(e.currentTarget, e))}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL */}
      <img src={page.url} alt={tr(`Photo of page ${number}`)} draggable={false} className="absolute inset-0 h-full w-full" />
      {corners !== WHOLE && (
        <>
          <svg aria-hidden viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full text-accent">
            <path
              fillRule="evenodd"
              fill="rgb(0 0 0 / 0.45)"
              stroke="currentColor"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              d={`M0 0H1V1H0Z M${corners.map((c) => c.join(' ')).join(' L')}Z`}
            />
          </svg>
          {corners.map((c, i) => (
            <button
              key={i}
              aria-label={tr(`${tr(NAMES[i]!)}, ${tr(`Page ${number}`)}. ${tr('Arrow keys move it.')}`)}
              onKeyDown={onKey(i)}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = i
                setPicked(i)
              }}
              onClick={(e) => e.stopPropagation()}
              onPointerMove={onMove}
              onPointerUp={stop}
              onPointerCancel={stop}
              className={`absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none rounded-full border-2 bg-accent/70 ${i === picked ? 'border-ink' : 'border-white'}`}
              style={{ left: `${c[0] * 100}%`, top: `${c[1] * 100}%` }}
            />
          ))}
        </>
      )}
    </div>
  )
}
