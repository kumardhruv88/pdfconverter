'use client'

import { Lock } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useT } from '@/i18n'
import { unlockFile } from '@/lib/pdf-runner'

type Props = { file: File; remaining: number; onUnlocked: (unlocked: File) => void; onCancel: () => void }

/** Asks for one locked file's password and unlocks it in the browser (FR-7). Give it a `key` per file. */
export function PasswordPrompt({ file, remaining, onUnlocked, onCancel }: Props) {
  const { t } = useT()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => input.current?.focus(), [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const unlocked = await unlockFile(file, password)
      setPassword('')
      onUnlocked(unlocked)
    } catch (err) {
      const wrong = (err as { code?: string }).code === 'WRONG_PASSWORD'
      setError(wrong ? t('That password is not correct.') : t('This file uses a kind of protection we can’t open.'))
      setBusy(false)
      input.current?.select()
    }
  }

  return (
    <form onSubmit={submit} aria-labelledby="unlock-title" className="space-y-3 rounded-2xl border border-accent bg-sheet p-5">
      <h2 id="unlock-title" className="flex items-center gap-2 font-medium">
        <Lock aria-hidden size={16} className="shrink-0" />
        <span className="min-w-0 break-words">{t('{name} is locked', { name: file.name })}</span>
      </h2>
      <p id="unlock-help" className="text-sm text-ink-2">
        {t('Enter its password to continue. It is unlocked on your device and the password is never sent anywhere. If the file opens without a password, it has editing restrictions: use the owner password. The result won’t be password-protected.')}
      </p>
      <label htmlFor="unlock-password" className="sr-only">
        {t('Password for {name}', { name: file.name })}
      </label>
      <input
        ref={input}
        id="unlock-password"
        type="password"
        required
        autoComplete="off"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        aria-describedby={error ? 'unlock-error' : 'unlock-help'}
        aria-invalid={Boolean(error)}
        className="w-full rounded-xl border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-accent"
      />
      {error && <p id="unlock-error" role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy || !password} className="press rounded-full bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-40">
          {busy ? t('Unlocking…') : t('Unlock and continue')}
        </button>
        <button type="button" onClick={onCancel} className="text-sm text-ink-2 hover:text-ink">
          {t('Cancel')}
        </button>
        {remaining > 0 && <span className="ml-auto text-xs text-ink-2">{t('{n} more locked', { n: remaining })}</span>}
      </div>
    </form>
  )
}
