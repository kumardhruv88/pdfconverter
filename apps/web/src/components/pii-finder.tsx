'use client'

import { ScanSearch } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useT } from '@/i18n'
import { ERRORS } from '@/lib/errors'
import { readPages } from '@/lib/pdfjs'
import { findPii, PII_LABELS } from '@/lib/pii'

type Row = { type: string; text: string; pages: number[] }

/** Looks for personal data on this device and lets the user pick what to remove. Never redacts by itself. */
export function PiiFinder({ file, onPick }: { file: File; onPick?: (terms: string[]) => void }) {
  const { t: tr } = useT()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  useEffect(() => onPick?.([...picked]), [picked, onPick])

  async function scan() {
    if (busy) return
    setError('')
    setBusy('Reading…')
    try {
      const pages = await readPages(file, (i, n) => setBusy(`Reading page ${i} of ${n}…`))
      if (!pages.some(Boolean)) return setError(ERRORS.SCAN_NO_TEXT!)
      const found = new Map<string, Row>()
      for (const f of findPii(pages)) {
        const row = found.get(f.text) ?? { type: f.type, text: f.text, pages: [] }
        if (!row.pages.includes(f.page)) row.pages.push(f.page)
        found.set(f.text, row)
      }
      setRows([...found.values()])
    } catch (e) {
      setError(ERRORS[(e as { code?: string }).code ?? ''] ?? 'Could not read this PDF.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="space-y-3 rounded-[10px] border border-rule bg-sheet p-4 text-sm">
      <button onClick={() => void scan()} aria-disabled={Boolean(busy)} className="flex items-center gap-2 rounded-full border border-rule px-3 py-1.5 hover:border-ink-2 aria-disabled:opacity-60">
        <ScanSearch aria-hidden size={14} /> {tr(busy || 'Find personal data')}
      </button>
      {error && <p role="alert" className="text-danger">{tr(error)}</p>}
      {!rows && !error && <p className="text-xs text-ink-2">{tr('Checked on your device: email addresses, phone numbers, card and bank numbers, ID numbers.')}</p>}
      <p role="status">{busy ? <span className="sr-only">{tr('Working…')}</span> : rows?.length ? tr('Found: {n}.', { n: rows.length }) : ''}</p>
      {rows && !rows.length && <p role="alert">{tr('Nothing found. Names, addresses and text inside pictures are not detected, so check those yourself.')}</p>}
      {rows && rows.length > 0 && (
        <>
          {onPick && (
            <div className="flex gap-3 text-xs">
              <button className="underline" onClick={() => setPicked(new Set(rows.map((r) => r.text)))}>{tr('Select all')}</button>
              <button className="underline" onClick={() => setPicked(new Set())}>{tr('Select none')}</button>
            </div>
          )}
          <ul className="max-h-72 space-y-1 overflow-auto">
            {rows.map((r) => {
              const body = (
                <>
                  <span className="min-w-0 flex-1 break-words font-mono text-xs">{r.text}</span>
                  <span className="text-xs text-ink-2">{tr(PII_LABELS[r.type] ?? r.type)} · {tr('p. {n}', { n: r.pages.join(', ') })}</span>
                </>
              )
              return (
                <li key={r.text}>
                  {onPick ? (
                    <label className="flex cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        checked={picked.has(r.text)}
                        onChange={(e) => {
                          const next = new Set(picked)
                          if (e.target.checked) next.add(r.text)
                          else next.delete(r.text)
                          setPicked(next)
                        }}
                      />
                      {body}
                    </label>
                  ) : (
                    <div className="flex items-center gap-3">{body}</div>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="text-xs text-ink-2">{tr('Names, addresses and text inside pictures are not detected. Check the document yourself too.')}</p>
        </>
      )}
    </div>
  )
}
