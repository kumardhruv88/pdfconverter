'use client'

import { Camera } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useT } from '@/i18n'
import { ERRORS } from '@/lib/errors'
import { photoCanvas, toJpeg } from '@/lib/photo'
import { fromHash, sendPicture, type Ticket } from '@/lib/relay'

/** The page the phone opens after scanning the QR code. */
export function PhoneSender() {
  const { t: tr } = useT()
  const [ticket, setTicket] = useState<Ticket | null | undefined>(undefined)
  const [sent, setSent] = useState(0)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const found = fromHash(window.location.hash)
    setTicket((t) => found ?? t ?? null) // effects run twice in development, and the second time the hash is gone
    window.history.replaceState(null, '', window.location.pathname) // keep the key out of the browser history
  }, [])

  async function send(files: File[]) {
    if (!ticket) return
    setError('')
    for (const [i, f] of files.entries()) {
      setBusy(files.length > 1 ? `Sending ${i + 1} of ${files.length}…` : 'Sending…')
      try {
        await sendPicture(ticket, await toJpeg(await photoCanvas(f, 3200)))
        setSent((n) => n + 1)
      } catch (e) {
        const code = (e as { code?: string }).code ?? ''
        setError(code === 'NOT_FOUND' ? 'This connection has ended. Scan a new code on your computer.' : (ERRORS[code] ?? 'That picture was not sent. Try again.'))
        break
      }
    }
    setBusy('')
  }

  if (ticket === undefined) return null
  if (!ticket) return <p className="text-lg text-ink-2">{tr('Open Scan to PDF on your computer, choose “Take the pictures with your phone” and scan the code it shows.')}</p>
  return (
    <div className="max-w-md space-y-5">
      <label className={`flex w-full items-center justify-center gap-3 rounded-full bg-accent py-5 text-lg text-on-accent focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${busy ? 'opacity-50' : 'cursor-pointer'}`}>
        <Camera aria-hidden size={22} /> {tr(busy || (sent ? 'Photograph the next page' : 'Photograph a page'))}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          disabled={Boolean(busy)}
          className="sr-only"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ''
            void send(files)
          }}
        />
      </label>
      <p role="status" className="text-center text-ink-2">
        {sent ? tr('Pictures sent: {n}. When you’re done, continue on your computer.', { n: sent }) : tr('Each picture goes straight to your computer.')}
      </p>
      {error && <p role="alert" className="text-danger">{tr(error)}</p>}
      <p className="text-xs text-ink-2">{tr('Lay the page flat on a darker surface and get all four corners in the picture.')}</p>
    </div>
  )
}
