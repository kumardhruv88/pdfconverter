'use client'

import { useT } from '@/i18n'
import { OCR_LANGUAGES } from '@/lib/languages'
import type { Field } from '@/lib/schema-form'

/** Same rule as in the tool registry, so the browser can point at a mistake before anything runs. */
export const PAGE_RANGE = '\\s*(all|\\d+(\\s*-\\s*\\d*)?(\\s*,\\s*\\d+(\\s*-\\s*\\d*)?)*)\\s*'

type Props = { fields: Field[]; values: Record<string, unknown>; onChange: (key: string, value: unknown) => void; idPrefix?: string }

export function OptionsForm({ fields, values, onChange, idPrefix = 'opt' }: Props) {
  const { t, lang } = useT()
  if (!fields.length) return <p className="text-sm text-ink-2">{t('No options for this tool.')}</p>
  const languageNames = new Intl.DisplayNames([lang], { type: 'language' })
  return (
    <div className="space-y-5">
      {fields.map((f) => {
        const id = `${idPrefix}-${f.key}`
        const v = values[f.key]
        if (f.kind === 'choice') {
          return (
            <fieldset key={f.key}>
              <legend className="mb-2 text-sm font-medium">{t(f.label)}</legend>
              <div className="flex flex-wrap gap-2">
                {f.options.map((o) => (
                  <label
                    key={String(o)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-sm focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${
                      v === o ? 'border-accent bg-accent text-on-accent' : 'border-rule hover:border-ink-2'
                    }`}
                  >
                    <input type="radio" name={id} className="sr-only" checked={v === o} onChange={() => onChange(f.key, o)} />
                    {t(String(o))}
                  </label>
                ))}
              </div>
            </fieldset>
          )
        }
        if (f.kind === 'select') {
          return (
            <div key={f.key}>
              <label htmlFor={id} className="mb-1 block text-sm font-medium">{t(f.label)}</label>
              <select
                id={id}
                value={String(v ?? '')}
                onChange={(e) => onChange(f.key, e.target.value)}
                className="w-full rounded-xl border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-accent"
              >
                {v === undefined && <option value="">{t('Choose…')}</option>}
                {f.options.map((o) => <option key={o.value} value={o.value}>{languageNames.of(o.value) ?? o.label}</option>)}
              </select>
            </div>
          )
        }
        if (f.kind === 'languages') {
          const chosen = Array.isArray(v) ? (v as string[]) : []
          return (
            <fieldset key={f.key}>
              <legend className="mb-1 text-sm font-medium">{t(f.label)}</legend>
              <p className="mb-2 text-xs text-ink-2">{t('Used to read scanned pages. Fewer is faster; up to {n}.', { n: f.max })}</p>
              <div className="flex flex-wrap gap-2">
                {OCR_LANGUAGES.map(({ code, name }) => {
                  const on = chosen.includes(code)
                  const disabled = on ? chosen.length === 1 : chosen.length >= f.max
                  return (
                    <label
                      key={code}
                      className={`rounded-full border px-3 py-1 text-sm focus-within:outline focus-within:outline-2 focus-within:outline-accent ${
                        on ? 'border-accent bg-accent text-on-accent' : 'border-rule hover:border-ink-2'
                      } ${disabled && !on ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={on}
                        disabled={disabled}
                        onChange={() => onChange(f.key, on ? chosen.filter((c) => c !== code) : [...chosen, code])}
                      />
                      {name}
                    </label>
                  )
                })}
              </div>
            </fieldset>
          )
        }
        if (f.kind === 'lines') {
          return (
            <div key={f.key}>
              <label htmlFor={id} className="mb-1 block text-sm font-medium">
                {t(f.label)} <span className="ml-1 font-normal text-ink-2">{t('one per line')}</span>
              </label>
              <textarea
                id={id}
                rows={3}
                spellCheck={false}
                autoComplete="off"
                value={String(v ?? '')}
                onChange={(e) => onChange(f.key, e.target.value)}
                className="w-full rounded-xl border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </div>
          )
        }
        if (f.kind === 'color') {
          return (
            <label key={f.key} htmlFor={id} className="flex items-center justify-between gap-3 text-sm font-medium">
              {t(f.label)}
              <input id={id} type="color" value={String(v ?? f.default)} onChange={(e) => onChange(f.key, e.target.value)} className="h-9 w-14 cursor-pointer rounded-lg border border-rule bg-sheet p-1" />
            </label>
          )
        }
        if (f.kind === 'number' && f.slider) {
          return (
            <div key={f.key}>
              <label htmlFor={id} className="mb-1 flex justify-between text-sm font-medium">
                {t(f.label)} <span className="tabular-nums font-normal text-ink-2">{String(v)}</span>
              </label>
              <input id={id} type="range" min={f.min} max={f.max} step={f.step} value={Number(v)} onChange={(e) => onChange(f.key, Number(e.target.value))} className="w-full" />
            </div>
          )
        }
        if (f.kind === 'toggle') {
          return (
            <label key={f.key} htmlFor={id} className="flex items-center gap-3 text-sm">
              <input id={id} type="checkbox" checked={Boolean(v)} onChange={(e) => onChange(f.key, e.target.checked)} />
              {t(f.label)}
            </label>
          )
        }
        return (
          <div key={f.key}>
            <label htmlFor={id} className="mb-1 block text-sm font-medium">
              {t(f.label)}
              {f.kind === 'page-range' && <span className="ml-2 font-normal text-ink-2">{t('e.g. all, 1-3, 5, 8-')}</span>}
              {f.kind === 'list' && <span className="ml-2 font-normal text-ink-2">{t('comma-separated')}</span>}
            </label>
            <input
              id={id}
              type={f.kind === 'number' ? 'number' : f.kind === 'password' ? 'password' : 'text'}
              value={String(v ?? '')}
              min={f.kind === 'number' ? f.min : undefined}
              max={f.kind === 'number' ? f.max : undefined}
              step={f.kind === 'number' ? f.step : undefined}
              required={f.kind === 'number' || ('required' in f && f.required)}
              pattern={f.kind === 'page-range' ? PAGE_RANGE : undefined}
              title={f.kind === 'page-range' ? t('e.g. all, 1-3, 5, 8-') : undefined}
              autoComplete={f.kind === 'password' ? 'new-password' : 'off'}
              onChange={(e) => onChange(f.key, e.target.value)}
              className="w-full rounded-xl border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-accent"
            />
          </div>
        )
      })}
    </div>
  )
}
