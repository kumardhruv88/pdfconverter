'use client'

import { Smartphone, X } from 'lucide-react'
import qrcode from 'qrcode-generator'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { ERRORS } from '@/lib/errors'
import { focusSoon } from '@/lib/focus'
import { openRelay, type Relay } from '@/lib/relay'

/** Shows a QR code. Pictures taken with the phone that scans it arrive here. */
export function PhoneLink({ onPicture }: { onPicture: (file: File) => void }) {
  const { t: tr } = useT()
  const [address, setAddress] = useState('')
  const [count, setCount] = useState(0)
  const [message, setMessage] = useState('')
  const relay = useRef<Relay | null>(null)
  const deliver = useRef(onPicture)
  useEffect(() => {
    deliver.current = onPicture
  }, [onPicture])
  const gone = useRef(false)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      relay.current?.close()
    }
  }, [])

  function stop() {
    relay.current?.close()
    relay.current = null
    setAddress('')
    focusSoon(panel.current, 'button')
  }

  async function start() {
    setMessage('')
    setCount(0)
    let r: Relay | undefined
    try {
      r = await openRelay()
      if (gone.current) return r.close()
      relay.current = r
      setAddress(`${window.location.origin}/scan/${r.hash}`)
      focusSoon(panel.current, 'button')
      await r.listen((bytes, number) => {
        setCount((c) => c + 1)
        deliver.current(new File([bytes as BlobPart], `phone-${number}.jpg`, { type: 'image/jpeg' }))
      })
    } catch (e) {
      r?.close()
      if (gone.current) return
      const code = (e as { code?: string }).code ?? ''
      setMessage(code === 'NOT_FOUND' ? 'The connection expired. Start it again to add more pages.' : (ERRORS[code] ?? 'Could not connect to the phone.'))
      relay.current = null
      setAddress('')
    }
  }

  return <div ref={panel} tabIndex={-1}>{address ? connected() : offer()}</div>

  function offer() {
    return (
      <div className="space-y-1">
        <button onClick={() => void start()} className="flex w-full items-center justify-center gap-2 rounded-full border border-rule py-2 hover:border-ink-2">
          <Smartphone aria-hidden size={16} /> {tr('Take the pictures with your phone')}
        </button>
        {message && <p role="alert" className="text-sm text-danger">{tr(message)}</p>}
      </div>
    )
  }
  function connected() {
  const local = /^(localhost|127\.|\[::1\])/.test(window.location.hostname)
  return (
    <section aria-label={tr('Phone connection')} className="flex flex-wrap gap-5 rounded-[10px] border border-rule bg-sheet p-4">
      <QrCode text={address} />
      <div className="min-w-0 flex-1 space-y-2 text-sm">
        <p className="font-medium">{tr('Scan this with your phone’s camera')}</p>
        <p className="text-ink-2">{tr('Pictures appear here as you take them. They are encrypted on the phone; our server passes them on and can’t see them.')}</p>
        {local && <p className="text-warn">{tr('This page runs on localhost, which a phone can’t open. It works on the published site.')}</p>}
        <p role="status">{count ? tr('Pictures received: {n}', { n: count }) : tr('Waiting for the phone…')}</p>
        <button onClick={stop} className="flex items-center gap-1 text-ink-2 hover:text-ink"><X aria-hidden size={14} /> {tr('Disconnect')}</button>
      </div>
    </section>
  )
  }
}

function QrCode({ text }: { text: string }) {
  const { t: tr } = useT()
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const n = qr.getModuleCount()
    let d = ''
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`
    return { size: n + 8, path: d } // 4 modules of quiet zone on each side
  }, [text])
  return (
    <svg role="img" aria-label={tr('QR code for your phone')} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="h-48 w-48 shrink-0 rounded bg-white">
      <path d={path} fill="#000" />
    </svg>
  )
}
