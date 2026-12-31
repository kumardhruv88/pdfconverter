'use client'

import {
  ArrowUpRight, Calendar, Circle, Highlighter, ImagePlus, Minus, Pencil, PenLine, Square, SquareDashed, Trash2, Type, Undo2,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import type { Place } from '@quire/pdf-client/sign-request'
import type { Box } from '@/lib/boxes'
import { fitPicture, fitText, PLACE_LABELS } from '@/lib/sign-places'
import { cssFont, readImage, type PlacedItem } from '@/lib/overlay-prep'
import { focusSoon } from '@/lib/focus'
import { Movable, Nudge, PageStage, pointIn, type StageInfo } from './page-stage'
import { SignaturePad, type Picture } from './signature-pad'

/** A place someone asked this person to fill; `id` is its position in the request. */
export type OpenPlace = Place & { id: number }
type Props = {
  kind: 'edit' | 'sign'
  file: File
  onLocked: (file: File) => void
  onChange: (items: PlacedItem[]) => void
  asked?: { name: string; places: OpenPlace[] }
}
type Shape = 'rect' | 'ellipse' | 'line' | 'arrow' | 'highlight' | 'whiteout'

const PEN = { color: '#1b2a6b', stroke: 2 }
const SHAPES: { type: Shape; label: string; icon: LucideIcon; look: object; h: number }[] = [
  { type: 'highlight', label: 'Highlight', icon: Highlighter, look: { color: '#ffe45c' }, h: 0.03 },
  { type: 'whiteout', label: 'White-out', icon: SquareDashed, look: { color: '#ffffff' }, h: 0.03 },
  { type: 'rect', label: 'Rectangle', icon: Square, look: { color: '#d92d20', stroke: 2 }, h: 0.1 },
  { type: 'ellipse', label: 'Ellipse', icon: Circle, look: { color: '#d92d20', stroke: 2 }, h: 0.1 },
  { type: 'line', label: 'Line', icon: Minus, look: { color: '#d92d20', stroke: 2 }, h: 0.1 },
  { type: 'arrow', label: 'Arrow', icon: ArrowUpRight, look: { color: '#d92d20', stroke: 2, flip: true }, h: 0.1 },
]
const nameOf = (it: PlacedItem) =>
  it.type === 'text' ? 'Text' : it.type === 'image' ? 'Picture' : it.type === 'pen' ? 'Drawing' : SHAPES.find((s) => s.type === it.type)!.label

/** Place things on top of a PDF page. Edit has shapes and a pen; Sign has signatures and dates. */
export function OverlayEditor({ kind, file, onLocked, onChange, asked }: Props) {
  const { t: tr } = useT()
  const [items, setItems] = useState<PlacedItem[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [pen, setPen] = useState(false)
  const [stroke, setStroke] = useState<[number, number][]>([])
  const [signing, setSigning] = useState(false)
  const [error, setError] = useState('')
  const target = useRef<OpenPlace | null>(null) // the place the signature is drawn for
  const signature = useRef<Picture | null>(null) // drawn once, used for every place
  const nextId = useRef(1)
  const urls = useRef<string[]>([])
  const stage = useRef<HTMLDivElement>(null)
  const tools = useRef<HTMLDivElement>(null)

  useEffect(() => onChange(items), [items, onChange])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  const patch = (id: number, change: object) =>
    setItems((l) => l.map((it) => (it.id === id ? ({ ...it, ...change } as PlacedItem) : it)))
  const remove = (id: number) => {
    setItems((l) => l.filter((it) => it.id !== id))
    setSelected(null)
    focusSoon(stage.current)
  }
  // cascade new objects so they don't hide each other
  const spot = (w: number, h: number): Box => {
    const shift = (items.length % 6) * 0.03
    return { x: Math.min(1 - w, (1 - w) / 2 + shift), y: Math.min(1 - h, 0.35 + shift), w, h }
  }
  function add({ page, width, height }: StageInfo, item: object, select = true) {
    const id = nextId.current++
    setItems((l) => [...l, { ...item, id, page, pageW: width, pageH: height } as PlacedItem])
    if (select) {
      setSelected(id)
      setPen(false)
    }
  }
  function addText(info: StageInfo, text: string) {
    const { w, h } = textSize(text, 14, info.width, info.height)
    add(info, { type: 'text', text, size: 14, color: '#111111', font: 'sans', bold: false, ...spot(w, h) })
  }
  function addPicture(info: StageInfo, p: Picture, share: number) {
    const url = URL.createObjectURL(new Blob([p.bytes as BlobPart]))
    urls.current.push(url)
    let w = share
    let h = (w * info.width * p.height) / p.width / info.height
    if (h > 0.5) [w, h] = [(w * 0.5) / h, 0.5]
    add(info, { type: 'image', bytes: p.bytes, format: p.format, url, ...spot(w, h) })
  }
  async function pick(info: StageInfo, f: File | undefined) {
    if (!f) return
    setError('')
    try {
      addPicture(info, await readImage(f), 0.4)
    } catch {
      setError('Could not read this picture.')
    }
  }

  const open = (asked?.places ?? []).filter((p) => !items.some((it) => it.place === p.id))
  function fill(info: StageInfo, place: OpenPlace, picture = signature.current) {
    const size = { width: info.width, height: info.height }
    if (place.kind === 'signature') {
      if (!picture) {
        target.current = place
        setSigning(true)
        focusSoon(tools.current, '[data-pad] :is(button, input)')
        return
      }
      const url = URL.createObjectURL(new Blob([picture.bytes as BlobPart]))
      urls.current.push(url)
      add(info, { type: 'image', bytes: picture.bytes, format: picture.format, url, place: place.id, ...fitPicture(place, picture, size) }, false)
    } else {
      const text = place.kind === 'name' ? asked!.name : new Date().toLocaleDateString()
      const fit = fitText(place, text, size)
      add(info, { type: 'text', text, color: '#111111', font: 'sans', bold: false, place: place.id, x: place.x, y: fit.y, size: fit.size, ...textSize(text, fit.size, info.width, info.height) }, false)
    }
    focusSoon(tools.current, '[data-next]')
  }

  const current = items.find((it) => it.id === selected)

  return (
    <PageStage
      file={file}
      onLocked={onLocked}
      toolbar={(info) => (
        <div ref={tools} tabIndex={-1} className="space-y-3">
          <div role="group" aria-label={tr('Add to the page')} className="flex flex-wrap gap-2">
            {kind === 'sign' && <Tool icon={PenLine} label="Signature" on={signing} onClick={() => setSigning(!signing)} />}
            <Tool icon={Type} label="Text" onClick={() => addText(info, kind === 'sign' ? 'Full name' : 'Text')} />
            {kind === 'sign' && <Tool icon={Calendar} label="Date" onClick={() => addText(info, new Date().toLocaleDateString())} />}
            {kind === 'edit' && (
              <>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-rule px-3 py-1.5 text-sm focus-within:outline focus-within:outline-2 focus-within:outline-accent hover:border-ink-2">
                  <ImagePlus aria-hidden size={14} /> {tr('Picture')}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      void pick(info, f)
                    }}
                  />
                </label>
                <Tool icon={Pencil} label="Pen" on={pen} onClick={() => { setPen(!pen); setSelected(null) }} />
                {SHAPES.map((s) => (
                  <Tool key={s.type} icon={s.icon} label={s.label} onClick={() => add(info, { type: s.type, ...s.look, ...spot(0.3, s.h) })} />
                ))}
              </>
            )}
            <Tool
              icon={Undo2}
              label="Undo last"
              disabled={!items.length}
              onClick={() => {
                setItems((l) => l.slice(0, -1))
                setSelected(null)
              }}
            />
          </div>
          {asked && (
            <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-rule bg-sheet p-3 text-sm">
              <p role="status">
                {open.length ? tr('Places left to fill: {n}. Press a marked place on the page.', { n: open.length }) : tr('All of your places are filled.')}
              </p>
              {open[0] && (
                <button
                  data-next
                  className="rounded-full border border-ink px-3 py-1.5"
                  onClick={() => {
                    const next = open.find((p) => p.page >= info.page) ?? open[0]!
                    if (next.page === info.page) fill(info, next)
                    else info.go(next.page)
                  }}
                >
                  {open.some((p) => p.page === info.page) ? tr('Fill the next place') : tr('Go to the next place')}
                </button>
              )}
            </div>
          )}
          {signing && (
            <div data-pad>
              <SignaturePad
                onCancel={() => {
                  setSigning(false)
                  target.current = null
                  focusSoon(tools.current, 'button')
                }}
                onDone={(p) => {
                  setSigning(false)
                  focusSoon(tools.current, 'button')
                  signature.current = p
                  const place = target.current
                  target.current = null
                  if (place && place.page === info.page) fill(info, place, p)
                  else addPicture(info, p, 0.3)
                }}
              />
            </div>
          )}
          {error && <p role="alert" className="text-sm text-danger">{tr(error)}</p>}
          {pen && <p className="text-sm text-ink-2">{tr('Draw on the page. Press Pen again when you’re done.')}</p>}
          {current && current.page === info.page && (
            <Properties item={current} onChange={(change) => patch(current.id, change)} onDelete={() => remove(current.id)} />
          )}
          <p className="text-xs text-ink-2">
            {kind === 'edit'
              ? tr('White-out only covers. The text below stays in the file: use Redact to remove it.')
              : tr('This is what people see. Add a digital signature in the options to show if the file is changed later.')}
          </p>
        </div>
      )}
    >
      {(info) => {
        const here = items.filter((it) => it.page === info.page)
        return (
          <div
            ref={stage}
            data-stage
            tabIndex={-1}
            className={`absolute inset-0 ${pen ? 'cursor-crosshair touch-none' : ''}`}
            onPointerDown={(e) => {
              if (!pen) {
                setSelected(null)
                return
              }
              e.currentTarget.setPointerCapture(e.pointerId)
              setStroke([pointIn(e.currentTarget, e)])
            }}
            onPointerMove={(e) => {
              if (!pen || !stroke.length) return
              const p = pointIn(e.currentTarget, e)
              setStroke((s) => [...s, p])
            }}
            onPointerUp={() => {
              if (stroke.length > 1) add(info, { type: 'pen', ...PEN, points: stroke, x: 0, y: 0, w: 1, h: 1 }, false)
              setStroke([])
            }}
            onPointerCancel={() => setStroke([])}
          >
            {/* one layer per object, in order, so what is on top here is on top in the saved PDF */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {here.map((it) => (
              <Layer key={it.id} it={it} info={info} />
            ))}
            {stroke.length > 1 && <Layer it={{ ...PEN, type: 'pen', points: stroke, x: 0, y: 0, w: 1, h: 1 } as unknown as PlacedItem} info={info} />}
            </div>
            {open.filter((p) => p.page === info.page).map((p) => (
              <button
                key={`place-${p.id}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => fill(info, p)}
                className="absolute flex items-center justify-center overflow-hidden rounded border-2 border-dashed border-[#1b2a6b] bg-[#1b2a6b]/10 text-xs font-medium text-[#1b2a6b] hover:bg-[#1b2a6b]/20"
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%`, height: `${p.h * 100}%` }}
              >
                {tr(PLACE_LABELS[p.kind])}
              </button>
            ))}
            {here.filter((it) => it.type !== 'pen').map((it) => (
              <Movable
                key={it.id}
                box={it}
                label={it.type === 'text' ? `${tr('Text')}: ${it.text}` : tr(nameOf(it))}
                selected={it.id === selected}
                resizable={it.type !== 'text'}
                ratio={it.type === 'image' ? it.w / it.h : undefined}
                className={pen ? 'pointer-events-none' : ''}
                onSelect={() => setSelected(it.id)}
                onChange={(b) => patch(it.id, { x: b.x, y: b.y, w: b.w, h: b.h })}
                onDelete={() => remove(it.id)}
                onOpen={() => {
                  setSelected(it.id)
                  focusSoon(tools.current, '[data-settings] :is(textarea, input, select, button)')
                }}
              />
            ))}
          </div>
        )
      }}
    </PageStage>
  )
}

function Tool({ icon: Icon, label, on, disabled, onClick }: { icon: LucideIcon; label: string; on?: boolean; disabled?: boolean; onClick: () => void }) {
  const { t: tr } = useT()
  return (
    <button
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm disabled:opacity-40 ${on ? 'border-ink bg-ink text-paper' : 'border-rule hover:border-ink-2'}`}
    >
      <Icon aria-hidden size={14} /> {tr(label)}
    </button>
  )
}

/** How an object looks. Purely visual: Movable on top handles input. */
function Layer({ it, info }: { it: PlacedItem; info: StageInfo }) {
  const at = { left: `${it.x * 100}%`, top: `${it.y * 100}%` }
  if (it.type === 'text') {
    const font = `${it.bold ? 'bold ' : ''}${it.size * info.scale}px/1.25 ${cssFont(it.font)}`
    return <span aria-hidden className="pointer-events-none absolute whitespace-pre" style={{ ...at, font, color: it.color }}>{it.text}</span>
  }
  if (it.type === 'image') {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={it.url} alt="" className="pointer-events-none absolute" style={{ ...at, width: `${it.w * 100}%`, height: `${it.h * 100}%` }} />
  }
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox={`0 0 ${info.width} ${info.height}`}
      preserveAspectRatio="none"
      style={it.type === 'highlight' ? { mixBlendMode: 'multiply' } : undefined}
    >
      <Drawing it={it} W={info.width} H={info.height} />
    </svg>
  )
}

/** Shapes in points, so they match the saved PDF. */
function Drawing({ it, W, H }: { it: PlacedItem; W: number; H: number }) {
  const [x, y, width, height] = [it.x * W, it.y * H, it.w * W, it.h * H]
  switch (it.type) {
    case 'rect':
    case 'ellipse': {
      const paint = it.fill ? { fill: it.color } : { fill: 'none', stroke: it.color, strokeWidth: it.stroke }
      if (it.type === 'rect') return <rect {...{ x, y, width, height }} {...paint} />
      return <ellipse cx={x + width / 2} cy={y + height / 2} rx={width / 2} ry={height / 2} {...paint} />
    }
    case 'highlight':
    case 'whiteout':
      return <rect {...{ x, y, width, height }} fill={it.color} />
    case 'line':
    case 'arrow': {
      let a = [x, it.flip ? y + height : y] as const
      let b = [x + width, it.flip ? y : y + height] as const
      if (it.reverse) [a, b] = [b, a]
      const back = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI
      const len = Math.max(8, it.stroke * 4)
      const head = [-1, 1].map((d) => back + (d * Math.PI) / 7).map((t) => `M${b[0]} ${b[1]}l${len * Math.cos(t)} ${len * Math.sin(t)}`)
      const d = `M${a.join(' ')}L${b.join(' ')}${it.type === 'arrow' ? head.join('') : ''}`
      return <path d={d} stroke={it.color} strokeWidth={it.stroke} strokeLinecap="round" fill="none" />
    }
    case 'pen': {
      const points = it.points.map(([px, py]) => `${px * W},${py * H}`).join(' ')
      return <polyline points={points} fill="none" stroke={it.color} strokeWidth={it.stroke} strokeLinecap="round" strokeLinejoin="round" />
    }
    default:
      return null
  }
}

function Properties({ item, onChange, onDelete }: { item: PlacedItem; onChange: (change: object) => void; onDelete: () => void }) {
  const { t: tr } = useT()
  const field = 'rounded-md border border-rule bg-paper px-2 py-1 text-sm'
  const row = 'flex items-center gap-2'
  const resized = (text: string, size: number) => ({ text, size, ...textSize(text, size, item.pageW, item.pageH) })
  const between = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number(v) || lo))
  return (
    <div data-settings role="group" aria-label={tr('{name} settings', { name: tr(nameOf(item)) })} className="flex flex-wrap items-center gap-3 rounded-[10px] border border-rule bg-sheet p-3 text-sm">
      {item.type === 'text' && (
        <>
          <textarea
            aria-label={tr('Text')}
            rows={2}
            maxLength={2000}
            value={item.text}
            onChange={(e) => onChange(resized(e.target.value, item.size))}
            className={`${field} basis-full`}
          />
          <label className={row}>
            {tr('Size')}
            <input type="number" min={6} max={144} value={item.size} className={`${field} w-20`} onChange={(e) => onChange(resized(item.text, between(e.target.value, 6, 144)))} />
          </label>
          <label className={row}>
            {tr('Font')}
            <select value={item.font} onChange={(e) => onChange({ font: e.target.value })} className={field}>
              <option value="sans">{tr('Sans')}</option>
              <option value="serif">{tr('Serif')}</option>
              <option value="mono">{tr('Mono')}</option>
            </select>
          </label>
          <label className={row}>
            <input type="checkbox" checked={Boolean(item.bold)} onChange={(e) => onChange({ bold: e.target.checked })} /> {tr('Bold')}
          </label>
        </>
      )}
      {'color' in item && item.color && (
        <label className={row}>
          {tr('Colour')}
          <input type="color" value={item.color} onChange={(e) => onChange({ color: e.target.value })} className="h-7 w-10" />
        </label>
      )}
      {'stroke' in item && (
        <label className={row}>
          {tr('Thickness')}
          <input type="number" min={0.5} max={20} step={0.5} value={item.stroke} className={`${field} w-20`} onChange={(e) => onChange({ stroke: between(e.target.value, 0.5, 20) })} />
        </label>
      )}
      {(item.type === 'rect' || item.type === 'ellipse') && (
        <label className={row}>
          <input type="checkbox" checked={Boolean(item.fill)} onChange={(e) => onChange({ fill: e.target.checked })} /> {tr('Filled')}
        </label>
      )}
      {(item.type === 'line' || item.type === 'arrow') && (
        <button className={field} onClick={() => onChange({ flip: !item.flip })}>{tr('Flip')}</button>
      )}
      {item.type === 'arrow' && <button className={field} onClick={() => onChange({ reverse: !item.reverse })}>{tr('Reverse')}</button>}
      {item.type !== 'pen' && (
        <Nudge box={item} ratio={item.type === 'image' ? item.w / item.h : undefined} resizable={item.type !== 'text'} onChange={({ x, y, w, h }) => onChange({ x, y, w, h })} />
      )}
      <button onClick={onDelete} className="ml-auto flex items-center gap-1 text-danger">
        <Trash2 aria-hidden size={14} /> {tr('Remove')}
      </button>
    </div>
  )
}

/** The grab area of a text object follows its content (an average letter is about half the size wide). */
function textSize(text: string, size: number, pageW: number, pageH: number) {
  const lines = text.split('\n')
  const w = (Math.max(3, ...lines.map((l) => l.length)) * size * 0.55) / pageW
  return { w: Math.min(1, w), h: Math.min(1, (lines.length * size * 1.25) / pageH) }
}
