'use client'

import type { FormInfo, FormValues, NewField } from '@quire/pdf-client/forms'
import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/i18n'
import { readForm } from '@/lib/pdf-runner'
import { FormBuilder, type Draft } from './form-builder'
import { PageStage } from './page-stage'

export type FormWork = { values: FormValues } | { fields: NewField[] }
type Props = { file: File; onLocked: (file: File) => void; onChange: (work: FormWork) => void }

const input = 'w-full rounded-xl border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-accent'
/** "applicant.first_name[0]" -> "applicant first name" */
const readable = (name: string) => name.replace(/\[\d+\]/g, '').replace(/[._]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim() || name

/** Lists the fields of a PDF form next to a preview of the page. */
export function FormEditor({ file, onLocked, onChange }: Props) {
  const { t: tr } = useT()
  const [form, setForm] = useState<FormInfo | null>(null)
  const [values, setValues] = useState<FormValues>({})
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'fill' | 'add' | null>(null)

  useEffect(() => {
    let gone = false
    readForm(file).then(
      (f) => {
        if (gone) return
        setForm(f)
        setValues(Object.fromEntries(f.fields.map((x) => [x.name, x.value])))
      },
      (e: { code?: string }) => {
        if (!gone && e.code !== 'PDF_ENCRYPTED') setError('Could not read the form in this PDF.')
      },
    )
    return () => {
      gone = true
    }
  }, [file])
  // a PDF without fields has nothing to fill in, so start with adding some
  const adding = mode ? mode === 'add' : form !== null && !form.fields.length
  useEffect(() => {
    if (!adding) onChange({ values })
  }, [adding, values, onChange])
  const onFields = useCallback((fields: NewField[]) => onChange({ fields }), [onChange])
  const set = (name: string, value: string | boolean) => setValues((v) => ({ ...v, [name]: value }))

  const tab = (on: boolean) => `rounded-full border px-3 py-1 text-sm ${on ? 'border-accent bg-accent text-on-accent' : 'border-rule hover:border-ink-2'}`
  return (
    <div className="space-y-4">
      <div role="group" aria-label={tr('What to do')} className="flex gap-2">
        <button aria-pressed={!adding} className={tab(!adding)} onClick={() => setMode('fill')}>{tr('Fill in')}</button>
        <button aria-pressed={adding} className={tab(adding)} onClick={() => setMode('add')}>{tr('Add fields')}</button>
      </div>
      {adding ? <FormBuilder file={file} onLocked={onLocked} onChange={onFields} fields={drafts} setFields={setDrafts} /> : fill()}
    </div>
  )

  function fill() {
    return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <div className="min-w-0"><PageStage file={file} onLocked={onLocked}>{() => null}</PageStage></div>
      <div className="space-y-4">
        {error && <p role="alert" className="text-danger">{tr(error)}</p>}
        {form?.signed && <p className="text-sm text-warn">{tr('This document is digitally signed. Changing it makes the signature invalid.')}</p>}
        {form && !form.fields.length && (
          <p className="text-ink-2">{tr('This PDF has no fillable fields yet. Choose “Add fields” to make some, or use Edit PDF to write on the page.')}</p>
        )}
        {form?.fields.map((f, i) => {
          const id = `field-${i}`
          const value = values[f.name] ?? ''
          const label = <>{readable(f.name)}{f.required && <span className="text-ink-2"> {tr('(required)')}</span>}</>
          if (f.kind === 'checkbox') {
            return (
              <label key={f.name} className="flex items-center gap-3 text-sm">
                <input type="checkbox" checked={value === true} onChange={(e) => set(f.name, e.target.checked)} /> {label}
              </label>
            )
          }
          return (
            <div key={f.name}>
              <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
              {f.kind === 'text' && f.multiline ? (
                <textarea id={id} rows={3} maxLength={f.maxLength} value={String(value)} onChange={(e) => set(f.name, e.target.value)} className={input} />
              ) : f.kind === 'text' ? (
                <input id={id} autoComplete="off" maxLength={f.maxLength} value={String(value)} onChange={(e) => set(f.name, e.target.value)} className={input} />
              ) : (
                <select id={id} value={String(value)} onChange={(e) => set(f.name, e.target.value)} className={input}>
                  <option value="">{tr('Not chosen')}</option>
                  {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              )}
            </div>
          )
        })}
      </div>
    </div>
    )
  }
}
