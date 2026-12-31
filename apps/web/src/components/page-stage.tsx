'use client'

import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, ChevronRight, FoldHorizontal, FoldVertical, UnfoldHorizontal, UnfoldVertical,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useT } from '@/i18n'
import { moveBox, resizeBox, type Box } from '@/lib/boxes'
import { openPreview, type Preview } from '@/lib/pdfjs'

export type StageInfo = { page: number; pages: number; width: number; height: number; scale: number; preview: Preview; go: (page: number) => void }

type Props = {
  file: File
  onLocked: (file: File) => void
  toolbar?: (info: StageInfo) => ReactNode
  children: (info: StageInfo) => ReactNode
}

/** One page of the PDF with something interactive on top. `scale` = CSS pixels per PDF point. */
export function PageStage({ file, onLocked, toolbar, children }: Props) {
  const { t: tr } = useT()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [page, setPage] = useState(1)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [cssWidth, setCssWidth] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let gone = false
    let opened: Preview | null = null
    openPreview(file).then(
      (p) => {
        opened = p
        if (gone) void p.close()
        else setPreview(p)
      },
      (e: { code?: string }) => {
        if (gone) return
        if (e.code === 'PDF_ENCRYPTED') onLocked(file)
        setError(e.code === 'PDF_ENCRYPTED' ? 'Unlock this PDF to see its pages.' : 'Could not read this PDF.')
      },
    )
    return () => {
      gone = true
      void opened?.close()
    }
  }, [file, onLocked])

  useEffect(() => {
    const el = frame.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setCssWidth(Math.min(820, Math.floor(entry!.contentRect.width))))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!preview || !cssWidth) return
    let gone = false
    // paint off screen and copy: pdf.js can't run two renders on one canvas while the user flips pages
    const buffer = document.createElement('canvas')
    preview.render(page, buffer, cssWidth).then(
      (s) => {
        const target = canvas.current
        if (gone || !target) return
        target.width = buffer.width
        target.height = buffer.height
        target.getContext('2d')!.drawImage(buffer, 0, 0)
        setSize(s)
      },
      () => {
        if (!gone) setError('Could not show this page.')
      },
    )
    return () => {
      gone = true
    }
  }, [preview, page, cssWidth])

  const go = (n: number) => {
    if (n === page) return
    setSize(null) // hide the overlay until the new page's own size is known
    setPage(n)
  }
  const info = preview && size && cssWidth ? { page, pages: preview.pages, ...size, scale: cssWidth / size.width, preview, go } : null

  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-danger">{tr(error)}</p>}
      {info && toolbar?.(info)}
      <div ref={frame}>
        {!error && !size && <p className="text-sm text-ink-2">{tr('Rendering page…')}</p>}
        <div className="relative bg-white shadow-sm" style={{ width: cssWidth || undefined, display: preview ? undefined : 'none' }}>
          <canvas ref={canvas} aria-hidden className="block h-auto w-full" />
          {info && <div className="absolute inset-0">{children(info)}</div>}
        </div>
      </div>
      {preview && preview.pages > 1 && (
        <nav aria-label={tr('Pages')} className="flex items-center gap-3 text-sm">
          <button aria-label={tr('Previous page')} disabled={page === 1} onClick={() => go(page - 1)} className="rounded-full border border-rule p-1.5 disabled:opacity-40">
            <ChevronLeft size={16} />
          </button>
          <span className="tabular-nums text-xs" aria-live="polite">{tr(`Page ${page} of ${preview.pages}`)}</span>
          <button aria-label={tr('Next page')} disabled={page === preview.pages} onClick={() => go(page + 1)} className="rounded-full border border-rule p-1.5 disabled:opacity-40">
            <ChevronRight size={16} />
          </button>
        </nav>
      )}
    </div>
  )
}

/** Pointer position as fractions of the element's box. */
export function pointIn(el: Element, e: { clientX: number; clientY: number }): [number, number] {
  const r = el.getBoundingClientRect()
  return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
}

type MovableProps = {
  box: Box
  label: string
  selected?: boolean
  ratio?: number
  resizable?: boolean
  className?: string
  /** The area is so big that a finger needs it to scroll the page. */
  scrolls?: boolean
  onSelect?: () => void
  onChange: (box: Box) => void
  onDelete?: () => void
  /** Enter: go to its settings. */
  onOpen?: () => void
  children?: ReactNode
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/** Drag to move, corner to resize. Keyboard: arrows move, Shift+arrows resize, Delete removes, Enter opens the settings. */
export function Movable({ box, label, selected, ratio, resizable = true, className = '', scrolls, onSelect, onChange, onDelete, onOpen, children }: MovableProps) {
  const { t: tr } = useT()
  const start = useRef<{ x: number; y: number; box: Box; resize: boolean; w: number; h: number } | null>(null)

  const down = (resize: boolean) => (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation()
    onSelect?.()
    const stage = e.currentTarget.closest('[data-stage]')?.getBoundingClientRect()
    if (!stage) return
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, y: e.clientY, box, resize, w: stage.width, h: stage.height }
  }
  const drag = (e: PointerEvent) => {
    const s = start.current
    if (!s) return
    e.stopPropagation()
    const dx = (e.clientX - s.x) / s.w
    const dy = (e.clientY - s.y) / s.h
    onChange(s.resize ? resizeBox(s.box, dx, dy, ratio) : moveBox(s.box, dx, dy))
  }
  const up = (e: PointerEvent) => {
    if (start.current) e.stopPropagation()
    start.current = null
  }
  const keys = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return // a button inside handles its own keys
    if ((e.key === 'Delete' || e.key === 'Backspace') && onDelete) {
      e.preventDefault()
      onDelete()
      return
    }
    if (e.key === 'Enter' && onOpen) {
      e.preventDefault()
      onOpen()
      return
    }
    const step = ARROWS[e.key]
    if (!step) return
    e.preventDefault()
    const [dx, dy] = [step[0] * 0.01, step[1] * 0.01]
    onChange(e.shiftKey && resizable ? resizeBox(box, dx || (ratio ? dy : 0), dy, ratio) : moveBox(box, dx, dy))
  }

  return (
    <div
      role="group"
      tabIndex={0}
      aria-label={[`${label}.`, tr('Arrow keys move it.'), resizable && tr('Shift and arrow keys resize it.'), onDelete && tr('Delete removes it.'), onOpen && tr('Enter opens its settings.')].filter(Boolean).join(' ')}
      onFocus={onSelect}
      onKeyDown={keys}
      onPointerDown={down(false)}
      onPointerMove={drag}
      onPointerUp={up}
      onPointerCancel={up}
      className={`absolute cursor-move select-none ${scrolls ? '[touch-action:pan-y_pinch-zoom]' : 'touch-none'} ${
        box.w < 0.05 || box.h < 0.03 ? "before:absolute before:-inset-1.5 before:content-['']" : ''
      } ${selected ? 'outline outline-2 outline-accent' : ''} ${className}`}
      style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
    >
      {children}
      {resizable && (
        <span
          aria-hidden
          onPointerDown={down(true)}
          onPointerMove={drag}
          onPointerUp={up}
          onPointerCancel={up}
          className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize touch-none rounded-full border-2 border-white bg-accent before:absolute before:-inset-2 before:content-['']"
        />
      )}
    </div>
  )
}

const STEP = 0.02
const NUDGES: { label: string; icon: LucideIcon; by: [number, number]; resize?: boolean }[] = [
  { label: 'Move left', icon: ArrowLeft, by: [-STEP, 0] },
  { label: 'Move right', icon: ArrowRight, by: [STEP, 0] },
  { label: 'Move up', icon: ArrowUp, by: [0, -STEP] },
  { label: 'Move down', icon: ArrowDown, by: [0, STEP] },
  { label: 'Narrower', icon: FoldHorizontal, by: [-STEP, 0], resize: true },
  { label: 'Wider', icon: UnfoldHorizontal, by: [STEP, 0], resize: true },
  { label: 'Shorter', icon: FoldVertical, by: [0, -STEP], resize: true },
  { label: 'Taller', icon: UnfoldVertical, by: [0, STEP], resize: true },
]

/** Buttons for people who can't drag. */
export function Nudge({ box, ratio, resizable = true, onChange }: { box: Box; ratio?: number; resizable?: boolean; onChange: (box: Box) => void }) {
  const { t: tr } = useT()
  // with fixed proportions the height follows the width
  const shown = NUDGES.filter((n) => !n.resize || (resizable && (!ratio || n.by[0] !== 0)))
  return (
    <div role="group" aria-label={tr('Position and size')} className="flex flex-wrap gap-1">
      {shown.map((n) => (
        <button
          key={n.label}
          type="button"
          aria-label={tr(n.label)}
          title={tr(n.label)}
          onClick={() => onChange(n.resize ? resizeBox(box, ...n.by, ratio) : moveBox(box, ...n.by))}
          className="rounded border border-rule p-1.5 text-ink-2 hover:border-ink-2 hover:text-ink"
        >
          <n.icon aria-hidden size={14} />
        </button>
      ))}
    </div>
  )
}
