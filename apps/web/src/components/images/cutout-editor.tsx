'use client'

import { Minus, Plus, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/i18n'
import { ERRORS } from '@/lib/errors'
import { combine, cutOut, objectAt, type Mask } from '@/lib/image/vision'
import { pointIn } from '../page-stage'
import { PictureStage, usePicture } from './stage'

/** Tap what should stay. More taps add parts or take them away. */
export function CutoutEditor({ file, background, onChange }: { file: File; background?: string; onChange: (work: { mask?: Mask }) => void }) {
  const { t } = useT()
  const { canvas, error } = usePicture(file)
  const [steps, setSteps] = useState<Mask[]>([])
  const [keep, setKeep] = useState(true)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const mask = steps.at(-1)
  useEffect(() => onChange(mask ? { mask } : {}), [mask, onChange])

  async function tap(x: number, y: number) {
    if (!canvas || busy) return
    setBusy(true)
    setFailed('')
    await new Promise((r) => setTimeout(r, 30)) // the model blocks the page for a moment: show the message first
    try {
      const found = await objectAt(canvas, x, y)
      setSteps((l) => [...l.slice(-19), combine(l.at(-1) ?? null, found, keep)])
    } catch {
      setFailed(ERRORS.MODEL_FAILED!)
    }
    setBusy(false)
  }
  const draw = useCallback((c: HTMLCanvasElement) => (mask ? cutOut(c, mask, background) : c), [mask, background])
  const chip = (on: boolean) => `flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${on ? 'border-accent bg-accent text-on-accent' : 'border-rule bg-sheet hover:border-ink-2'}`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" aria-pressed={keep} onClick={() => setKeep(true)} className={chip(keep)}><Plus aria-hidden size={14} /> {t('Keep')}</button>
        <button type="button" aria-pressed={!keep} onClick={() => setKeep(false)} className={chip(!keep)}><Minus aria-hidden size={14} /> {t('Take away')}</button>
        <button type="button" onClick={() => void tap(0.5, 0.5)} className={chip(false)}>{t('Use the middle')}</button>
        <button type="button" disabled={!steps.length} onClick={() => setSteps((l) => l.slice(0, -1))} className={`${chip(false)} disabled:opacity-40`}><Undo2 aria-hidden size={14} /> {t('Undo last')}</button>
      </div>
      <p role="status" className="text-sm text-ink-2">
        {busy ? t('Finding its outline…') : mask ? t('Tap more parts to add them, or switch to “Take away”.') : t('Tap the person or thing you want to keep.')}
      </p>
      {failed && <p role="alert" className="text-sm text-danger">{t(failed)}</p>}
      <PictureStage picture={canvas} error={error} draw={draw} label="Your picture" checks>
        <div className={`absolute inset-0 ${busy ? 'cursor-wait' : 'cursor-pointer'}`} onClick={(e) => void tap(...pointIn(e.currentTarget, e))} />
      </PictureStage>
    </div>
  )
}
