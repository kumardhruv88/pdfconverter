'use client'

import type { Field } from '@/lib/schema-form'

type Props = { fields: Field[]; values: Record<string, unknown>; onChange: (key: string, value: unknown) => void }

export function OptionsForm({ fields, values, onChange }: Props) {
  if (!fields.length) return <p className="text-sm text-ink-2">No options for this tool.</p>
  return (
    <div className="space-y-5">
      {fields.map((f) => {
        const id = `opt-${f.key}`
        const v = values[f.key]
        if (f.kind === 'choice') {
          return (
            <fieldset key={f.key}>
              <legend className="mb-2 text-sm font-medium">{f.label}</legend>
              <div className="flex flex-wrap gap-2">
                {f.options.map((o) => (
                  <label
                    key={String(o)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${
                      v === o ? 'border-ink bg-ink text-paper' : 'border-rule hover:border-ink-2'
                    }`}
                  >
                    <input type="radio" name={id} className="sr-only" checked={v === o} onChange={() => onChange(f.key, o)} />
                    {String(o)}
                  </label>
                ))}
              </div>
            </fieldset>
          )
        }
        if (f.kind === 'toggle') {
          return (
            <label key={f.key} htmlFor={id} className="flex items-center gap-3 text-sm">
              <input id={id} type="checkbox" checked={Boolean(v)} onChange={(e) => onChange(f.key, e.target.checked)} />
              {f.label}
            </label>
          )
        }
        return (
          <div key={f.key}>
            <label htmlFor={id} className="mb-1 block text-sm font-medium">
              {f.label}
              {f.kind === 'page-range' && <span className="ml-2 font-normal text-ink-2">e.g. all, 1-3, 5, 8-</span>}
              {f.kind === 'list' && <span className="ml-2 font-normal text-ink-2">comma-separated</span>}
            </label>
            <input
              id={id}
              type={f.kind === 'number' ? 'number' : f.kind === 'password' ? 'password' : 'text'}
              value={String(v ?? '')}
              min={f.kind === 'number' ? f.min : undefined}
              max={f.kind === 'number' ? f.max : undefined}
              step={f.kind === 'number' ? f.step : undefined}
              required={'required' in f ? f.required : undefined}
              autoComplete={f.kind === 'password' ? 'new-password' : 'off'}
              onChange={(e) => onChange(f.key, e.target.value)}
              className="w-full rounded-md border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-accent"
            />
          </div>
        )
      })}
    </div>
  )
}
