'use client'

import { useRef, useState, type PointerEvent } from 'react'
import { useT } from '@/i18n'
import { findContent } from '@/lib/content-box'
import { canvasBytes, readImage } from '@/lib/overlay-prep'

export type Picture = { bytes: Uint8Array; format: 'png' | 'jpg'; width: number; height: number }

const MODES = ['draw', 'type', 'upload'] as const
const INK = '#1b2a6b'
const SCRIPT = '"Segoe Script", "Snell Roundhand", "Apple Chancery", "Brush Script MT", cursive'

/** Cuts the empty space around the ink and keeps the background transparent. */
async function trimmed(source: HTMLCanvasElement): Promise<Picture | null> {
  const { width, height } = source
  const data = source.getContext('2d')!.getImageData(0, 0, width, height).data
  const ink = new Uint8ClampedArray(data.length).fill(255) // transparent counts as white
  for (let i = 3; i < data.length; i += 4) if (data[i]! > 10) ink[i - 3] = 0
  const box = findContent(ink, width, height)
  if (!box) return null
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(box.w * width))
  out.height = Math.max(1, Math.round(box.h * height))
  out.getContext('2d')!.drawImage(source, -box.x * width, -box.y * height)
  return { bytes: await canvasBytes(out), format: 'png', width: out.width, height: out.height }
}

function typed(name: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 2000
  c.height = 400
  const ctx = c.getContext('2d')!
  ctx.font = `160px ${SCRIPT}`
  ctx.font = `${Math.min(160, (160 * 1800) / Math.max(1, ctx.measureText(name).width))}px ${SCRIPT}`
  ctx.fillStyle = INK
  ctx.fillText(name, 60, 240)
  return c
}

/** Draw, type or upload a signature. It stays in this tab: nothing is saved or sent. */
export function SignaturePad({ onDone, onCancel }: { onDone: (p: Picture) => void; onCancel: () => void }) {
  const { t: tr } = useT()
  const [mode, setMode] = useState<(typeof MODES)[number]>('draw')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const last = useRef<[number, number] | null>(null)

  const at = (e: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const c = e.currentTarget
    const r = c.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height]
  }
  const stroke = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return
    const p = at(e)
    const ctx = e.currentTarget.getContext('2d')!
    ctx.strokeStyle = INK
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(...last.current)
    ctx.lineTo(...p)
    ctx.stroke()
    last.current = p
  }
  const lift = () => {
    last.current = null
  }

  async function use() {
    const source = mode === 'type' ? typed(name) : canvas.current
    const picture = source && (await trimmed(source))
    if (picture) onDone(picture)
    else setError(mode === 'type' ? 'Type your name first.' : 'Draw your signature first.')
  }

  return (
    <div role="group" aria-label={tr('Create a signature')} className="space-y-3 rounded-[10px] border border-rule bg-sheet p-4">
      <div role="group" aria-label={tr('How to sign')} className="flex gap-2 text-sm">
        {MODES.map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            onClick={() => {
              setMode(m)
              setError('')
            }}
            className={`rounded-full border px-3 py-1 capitalize ${mode === m ? 'border-ink bg-ink text-paper' : 'border-rule hover:border-ink-2'}`}
          >
            {tr(m)}
          </button>
        ))}
      </div>
      {mode === 'draw' && (
        <canvas
          ref={canvas}
          width={1200}
          height={360}
          role="img"
          aria-label={tr('Draw your signature here. To use the keyboard, choose Type instead.')}
          className="w-full cursor-crosshair touch-none rounded-md border border-rule bg-white"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            last.current = at(e)
            stroke(e)
          }}
          onPointerMove={stroke}
          onPointerUp={lift}
          onPointerCancel={lift}
        />
      )}
      {mode === 'type' && (
        <input
          aria-label={tr('Your name')}
          placeholder={tr('Your name')}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-md border border-rule bg-white px-3 py-2 text-3xl"
          style={{ fontFamily: SCRIPT, color: INK }}
        />
      )}
      {mode === 'upload' && (
        <label className="block text-sm text-ink-2">
          {tr('Picture of your signature, best as a PNG with a transparent background')}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="mt-2 block"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              try {
                onDone(await readImage(f))
              } catch {
                setError('Could not read this picture.')
              }
            }}
          />
        </label>
      )}
      {error && <p role="alert" className="text-sm text-danger">{tr(error)}</p>}
      <div className="flex items-center gap-3 text-sm">
        {mode !== 'upload' && <button onClick={() => void use()} className="rounded-full bg-ink px-4 py-1.5 text-paper">{tr('Place on page')}</button>}
        {mode === 'draw' && (
          <button onClick={() => canvas.current?.getContext('2d')!.clearRect(0, 0, 1200, 360)} className="text-ink-2 hover:text-ink">{tr('Clear')}</button>
        )}
        <button onClick={onCancel} className="text-ink-2 hover:text-ink">{tr('Cancel')}</button>
      </div>
    </div>
  )
}
