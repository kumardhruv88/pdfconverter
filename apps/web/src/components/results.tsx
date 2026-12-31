'use client'

import { Download, Share2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useT } from '@/i18n'
import type { ServerOutput } from '@/lib/jobs'
import { toFile } from '@/lib/run-tool'
import { zipOutputs } from '@/lib/zip'

const mb = (n: number) => (n < 1_048_576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1_048_576).toFixed(n > 10_485_760 ? 0 : 1)} MB`)

/** Download links for finished files. Owns the object URLs, so they are freed when it goes away. `before`: sizes to compare with. */
export function Results({ outputs, zipName, before }: { outputs: ServerOutput[]; zipName: string; before?: number[] }) {
  const { t } = useT()
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    const made = outputs.map((o) => URL.createObjectURL(new Blob([o.bytes as BlobPart], { type: o.mime })))
    setUrls(made)
    return () => made.forEach((u) => URL.revokeObjectURL(u))
  }, [outputs])

  // phones and some computers can hand files to email or a chat app
  const files = useMemo(() => outputs.map(toFile), [outputs])
  const canShare = typeof navigator !== 'undefined' && Boolean(navigator.canShare?.({ files }))

  const note = outputs.find((o) => o.note)?.note
  const pictures = outputs.every((o) => o.mime.startsWith('image/'))

  const downloadAll = () => {
    const url = URL.createObjectURL(zipOutputs(outputs))
    Object.assign(document.createElement('a'), { href: url, download: `${zipName}.zip` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  return (
    <div className="space-y-4">
      {outputs.length > 1 && (
        <button onClick={downloadAll} className="inline-flex items-center gap-2 rounded-full border border-accent text-accent hover:bg-accent/5 px-4 py-2">
          <Download aria-hidden size={16} /> {t('Download all ({n} files, .zip)', { n: outputs.length })}
        </button>
      )}
      {note && <p className="text-sm text-ink-2">{t(note)}</p>}
      <ul className={pictures ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-2'}>
        {outputs.map((o, i) => (
          <li key={i} className={pictures ? 'flex min-w-0 flex-col items-start gap-3 rounded-2xl bg-paper p-3' : undefined}>
            {pictures && urls[i] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urls[i]} alt={o.name} loading="lazy" className="checks h-56 w-full rounded-xl object-contain" />
            )}
            <a href={urls[i]} download={o.name} className="inline-flex max-w-full items-center gap-3 text-lg press rounded-full bg-accent px-4 py-2 font-medium text-on-accent">
              <Download aria-hidden size={16} className="shrink-0" /> <span className="truncate">{o.name}</span>
              <span className="shrink-0 tabular-nums text-xs opacity-70">{before?.[i] ? `${mb(before[i])} → ` : ''}{mb(o.bytes.byteLength)}</span>
            </a>
          </li>
        ))}
      </ul>
      {canShare && (
        <button
          onClick={() => void navigator.share({ files }).catch(() => {})} // closed without sharing
          className="inline-flex items-center gap-2 rounded-full border border-accent text-accent hover:bg-accent/5 px-4 py-2"
        >
          <Share2 aria-hidden size={16} /> {t('Share')}
        </button>
      )}
    </div>
  )
}
