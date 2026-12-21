'use client'

import type { Certificate } from '@quire/pdf-client/certificate'
import { useEffect, useState } from 'react'
import { useT } from '@/i18n'

type Mode = 'none' | 'file' | 'new'
const MODES: { mode: Mode; label: string; hint: string }[] = [
  { mode: 'none', label: 'Not needed', hint: 'Only what you place on the page.' },
  { mode: 'file', label: 'My certificate', hint: 'A .p12 or .pfx file from a certificate provider or your company.' },
  { mode: 'new', label: 'One-time', hint: 'Shows whether the file was changed later. It does not prove who you are: PDF readers will say the signer is unknown.' },
]
const input = 'w-full rounded-md border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-accent'

/** Optional digital signature on top of the visible one. Key and password stay in this tab. */
export function CertificatePanel({ onChange }: { onChange: (certificate: Certificate | null) => void }) {
  const { t } = useT()
  const [mode, setMode] = useState<Mode>('none')
  const [p12, setP12] = useState<{ name: string; bytes: Uint8Array } | null>(null)
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [reason, setReason] = useState('')

  useEffect(() => {
    if (mode === 'none') onChange(null)
    // an empty file is reported as unreadable when the button is pressed
    else onChange(mode === 'file' ? { p12: p12?.bytes ?? new Uint8Array(), password, reason } : { name, reason })
  }, [mode, p12, password, name, reason, onChange])

  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="mb-2 text-sm font-medium">{t('Digital signature')}</legend>
      <div className="space-y-2">
        {MODES.map((m) => (
          <label key={m.mode} className="flex items-start gap-2 text-sm">
            <input type="radio" name="certificate" className="mt-1" checked={mode === m.mode} onChange={() => setMode(m.mode)} />
            <span>
              {t(m.label)}
              {mode === m.mode && <span className="block text-xs text-ink-2">{t(m.hint)}</span>}
            </span>
          </label>
        ))}
      </div>
      {mode === 'file' && (
        <>
          <label className="block cursor-pointer truncate rounded-md border border-dashed border-rule px-3 py-2 text-sm focus-within:border-accent hover:border-ink-2">
            {p12?.name ?? t('Choose the certificate file')}
            <input
              type="file"
              accept=".p12,.pfx,application/x-pkcs12"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (f) setP12({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })
              }}
            />
          </label>
          <div>
            <label htmlFor="cert-password" className="mb-1 block text-sm">{t('Its password')}</label>
            <input id="cert-password" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
          </div>
        </>
      )}
      {mode === 'new' && (
        <div>
          <label htmlFor="cert-name" className="mb-1 block text-sm">{t('Your name')}</label>
          <input id="cert-name" maxLength={64} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={input} />
        </div>
      )}
      {mode !== 'none' && (
        <>
          <div>
            <label htmlFor="cert-reason" className="mb-1 block text-sm">{t('Reason (optional)')}</label>
            <input id="cert-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} className={input} />
          </div>
          <p className="text-xs text-ink-2">{t('Signing happens on your device. The certificate and its password are not sent anywhere or saved.')}</p>
        </>
      )}
    </fieldset>
  )
}
