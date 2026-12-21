'use client'

import type { NewField } from '@quire/pdf-client/forms'
import { Sparkles, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useT } from '@/i18n'
import { findFormFields } from '@/lib/pdfjs'
import { Movable, PageStage } from './page-stage'

type Draft = NewField & { id: number; choices: string }
type Kind = NewField['kind']

const KINDS: { kind: Kind; label: string; w: number; h: number }[] = [
  { kind: 'text', label: 'Text', w: 0.35, h: 0.028 },
  { kind: 'multiline', label: 'Paragraph', w: 0.5, h: 0.1 },
  { kind: 'checkbox', label: 'Tick box', w: 0.025, h: 0.018 },
  { kind: 'choice', label: 'Dropdown', w: 0.3, h: 0.028 },
]
const labelOf = (kind: Kind) => KINDS.find((k) => k.kind === kind)!.label
const chip = 'flex items-center gap-2 rounded-full border border-rule px-3 py-1.5 hover:border-ink-2 disabled:opacity-50'
const input = 'w-full rounded-md border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-accent'

/** Turns a flat PDF into a fillable one. Fields can be found automatically, then checked by the person. */
export function FormBuilder({ file, onLocked, onChange }: { file: File; onLocked: (file: File) => void; onChange: (fields: NewField[]) => void }) {
  const { t: tr } = useT()
  const [fields, setFields] = useState<Draft[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(
    () => onChange(fields.map(({ id: _id, choices, ...f }) => (f.kind === 'choice' ? { ...f, options: choices.split('\n') } : f))),
    [fields, onChange],
  )

  const add = (items: Omit<Draft, 'id'>[]) => {
    const first = Math.max(0, ...fields.map((f) => f.id)) + 1
    setFields((l) => [...l, ...items.map((f, i) => ({ ...f, id: first + i }))])
    return first
  }
  const patch = (id: number, change: Partial<Draft>) => setFields((l) => l.map((f) => (f.id === id ? { ...f, ...change } : f)))
  const remove = (id: number) => {
    setFields((l) => l.filter((f) => f.id !== id))
    setSelected((s) => (s === id ? null : s))
  }

  async function detect() {
    setBusy(true)
    setStatus('Looking…')
    try {
      const found = await findFormFields(file, (i, n) => setStatus(`Looking at page ${i} of ${n}…`))
      // running it twice must not stack fields on top of each other
      const fresh = found.filter((f) => !fields.some((o) => o.page === f.page && Math.abs(o.x - f.x) < 0.02 && Math.abs(o.y - f.y) < 0.02))
      add(fresh.map((f) => ({ ...f, name: f.name || labelOf(f.kind), border: false, choices: '' })))
      setStatus(fresh.length ? `Found ${fresh.length} on all pages. Check them, and remove what isn’t a field.` : 'Nothing new found. Add fields by hand.')
    } catch {
      setStatus('Could not look through this PDF.')
    } finally {
      setBusy(false)
    }
  }

  const current = fields.find((f) => f.id === selected)
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_16rem]">
      <div className="min-w-0">
        <PageStage
          file={file}
          onLocked={onLocked}
          toolbar={({ page }) => (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <button className={chip} disabled={busy} onClick={() => void detect()}>
                <Sparkles aria-hidden size={14} /> {tr('Find fields')}
              </button>
              {KINDS.map((k) => (
                <button
                  key={k.kind}
                  className={chip}
                  onClick={() =>
                    setSelected(
                      add([{ page, kind: k.kind, name: k.label, x: 0.3, y: 0.3 + (fields.length % 8) * 0.03, w: k.w, h: k.h, border: true, choices: 'Yes\nNo' }]),
                    )
                  }
                >
                  + {tr(k.label)}
                </button>
              ))}
              <span role="status" className="basis-full text-xs text-ink-2">
                {tr(status || 'Everything happens on your device.')}
              </span>
            </div>
          )}
        >
          {({ page }) => (
            <div data-stage className="absolute inset-0">
              {fields.filter((f) => f.page === page).map((f) => (
                <Movable
                  key={f.id}
                  box={f}
                  label={`${tr(labelOf(f.kind))}: ${f.name}`}
                  selected={f.id === selected}
                  className="border border-accent bg-accent/15"
                  onSelect={() => setSelected(f.id)}
                  onChange={({ x, y, w, h }) => patch(f.id, { x, y, w, h })}
                  onDelete={() => remove(f.id)}
                >
                  {f.kind !== 'checkbox' && <span className="pointer-events-none block truncate px-1 text-[10px] leading-tight text-ink">{f.name}</span>}
                </Movable>
              ))}
            </div>
          )}
        </PageStage>
      </div>

      <div className="space-y-4 text-sm">
        {current ? (
          <section aria-label={tr('Selected field')} className="space-y-3 rounded-[10px] border border-rule bg-sheet p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-medium">{tr(labelOf(current.kind))}</h3>
              <button aria-label={tr('Remove this field')} onClick={() => remove(current.id)} className="p-1 text-ink-2 hover:text-danger"><X size={16} /></button>
            </div>
            <div>
              <label htmlFor="field-name" className="mb-1 block font-medium">{tr('Name')}</label>
              <input id="field-name" maxLength={80} value={current.name} onChange={(e) => patch(current.id, { name: e.target.value })} className={input} />
            </div>
            {current.kind === 'choice' && (
              <div>
                <label htmlFor="field-choices" className="mb-1 block font-medium">{tr('Choices, one per line')}</label>
                <textarea id="field-choices" rows={4} value={current.choices} onChange={(e) => patch(current.id, { choices: e.target.value })} className={input} />
              </div>
            )}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={Boolean(current.required)} onChange={(e) => patch(current.id, { required: e.target.checked })} /> {tr('Must be filled in')}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={Boolean(current.border)} onChange={(e) => patch(current.id, { border: e.target.checked })} /> {tr('Draw a border')}
            </label>
          </section>
        ) : (
          <p className="text-ink-2">{tr('Select a field to name it.')}</p>
        )}
        {fields.length > 0 && (
          <p className="text-ink-2">
            {tr('Fields: {n}', { n: fields.length })}{' '}
            <button className="ml-2 underline hover:text-danger" onClick={() => { setFields([]); setSelected(null) }}>{tr('Remove all')}</button>
          </p>
        )}
      </div>
    </div>
  )
}
