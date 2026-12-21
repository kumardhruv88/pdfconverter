'use client'

import { ArrowLeftRight, ChevronLeft, ChevronRight, FileText } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { compareText, shorten, type Change } from '@/lib/diff'
import { ERRORS } from '@/lib/errors'
import { comparePages, readPages } from '@/lib/pdfjs'
import { DropZone } from './drop-zone'
import { useFiles } from './files-provider'
import { PrivacyBadge } from './privacy-badge'

type Result = { changes: Change[]; pages: number; noText: boolean }

/** Two PDFs side by side: which words changed, and which spots on the page look different. */
export function CompareWorkspace() {
  const { t: tr } = useT()
  const { files, setFiles } = useFiles()
  const [a, b] = files.filter((f) => /\.pdf$/i.test(f.name))
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const round = useRef(0) // goes up when the files change: results of an older round are dropped
  useEffect(() => {
    round.current++
    setResult(null)
    setError('')
    setBusy('')
  }, [a, b])

  async function run() {
    if (!a || !b || busy) return
    const mine = ++round.current
    const show = (text: string) => round.current === mine && setBusy(text)
    setBusy('Reading…')
    setError('')
    try {
      const pa = await readPages(a, (i, n) => show(`Original: page ${i} of ${n}`))
      const pb = await readPages(b, (i, n) => show(`New version: page ${i} of ${n}`))
      show('Comparing…')
      await new Promise((r) => setTimeout(r, 30)) // let the browser paint before the heavy part
      if (round.current !== mine) return
      setResult({ changes: compareText(pa, pb), pages: Math.max(pa.length, pb.length), noText: !pa.some(Boolean) || !pb.some(Boolean) })
    } catch (e) {
      if (round.current !== mine) return
      const code = (e as { code?: string }).code ?? ''
      setError(code === 'PDF_ENCRYPTED' ? 'One of these PDFs is locked. Use Unlock PDF first.' : (ERRORS[code] ?? 'Could not compare these files.'))
    } finally {
      show('')
    }
  }

  const edits = result?.changes.filter((c) => c.kind !== 'same').length ?? 0
  return (
    <div className="space-y-6">
      {(!a || !b) && <DropZone onFiles={(f) => setFiles([...files, ...f].slice(-2))} accept=".pdf" compact={Boolean(a)} />}
      {a && (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          {[a, b].map((f, i) => (
            <div key={i} className={`min-w-0 rounded-[10px] border border-rule bg-sheet p-4 ${i ? 'sm:order-3' : ''}`}>
              <p className="text-xs text-ink-2">{i ? tr('New version') : tr('Original')}</p>
              <p className="flex items-center gap-2">
                <FileText aria-hidden size={16} className="shrink-0" />
                <span className="truncate">{f?.name ?? tr('Add the second PDF')}</span>
              </p>
            </div>
          ))}
          <button
            aria-label={tr('Swap the two files')}
            disabled={!b}
            onClick={() => b && setFiles([b, a])}
            className="justify-self-center rounded-full border border-rule p-2 disabled:opacity-40 sm:order-2"
          >
            <ArrowLeftRight size={16} />
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button
          onClick={() => void run()}
          disabled={!a || !b}
          aria-disabled={Boolean(busy)}
          className="rounded-full bg-ink px-6 py-2.5 text-paper disabled:cursor-not-allowed disabled:opacity-40"
        >
          {tr(busy || 'Compare')}
        </button>
        <span role="status" className="sr-only">{busy ? tr('Working…') : ''}</span>
        {a && <button onClick={() => setFiles([])} className="text-sm text-ink-2 hover:text-danger">{tr('Clear')}</button>}
        <PrivacyBadge local />
      </div>
      {error && <p role="alert" className="text-danger">{tr(error)}</p>}

      {result && a && b && (
        <>
          <section aria-label={tr('Text changes')} className="animate-settle space-y-3">
            <h2 className="font-display text-3xl">
              {edits ? tr('Text changes: {n}', { n: edits }) : result.noText ? tr('No text to compare.') : tr('The text is the same.')}
            </h2>
            {result.noText && (
              <p className="text-sm text-warn">{tr('One of the files has no text, probably because it is a scan. Run OCR on it first, or compare the pages below.')}</p>
            )}
            {edits > 0 && (
              <div className="max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-[10px] border border-rule bg-sheet p-5 leading-relaxed">
                {result.changes.map((c, i) => {
                  if (c.kind === 'same') {
                    return <span key={i} className="text-ink-2">{shorten(c.text, i === 0, i === result.changes.length - 1)} </span>
                  }
                  const gone = c.kind === 'removed'
                  const Tag = gone ? 'del' : 'ins'
                  return (
                    <Tag key={i} className={gone ? 'bg-danger/15 text-danger' : 'bg-accent/15 font-medium text-ink'}>
                      <span className="mr-1 font-mono text-[10px]">{gone ? tr(`− ${tr('p. {n}', { n: c.pageA! })}`) : tr(`+ ${tr('p. {n}', { n: c.pageB! })}`)}</span>
                      {c.text}{' '}
                    </Tag>
                  )
                })}
              </div>
            )}
          </section>
          <PagePair a={a} b={b} pages={result.pages} />
        </>
      )}
    </div>
  )
}

function PagePair({ a, b, pages }: { a: File; b: File; pages: number }) {
  const { t: tr } = useT()
  const [page, setPage] = useState(1)
  const [state, setState] = useState<{ changed: number } | 'busy' | 'failed'>('busy')
  const left = useRef<HTMLCanvasElement>(null)
  const right = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let gone = false
    setState('busy')
    comparePages(a, b, page).then(
      (r) => {
        if (gone) return
        for (const [target, image] of [[left.current, r.a], [right.current, r.b]] as const) {
          if (!target) continue
          target.width = image.width
          target.height = image.height
          target.getContext('2d')!.drawImage(image, 0, 0)
        }
        setState({ changed: r.changed })
      },
      () => !gone && setState('failed'),
    )
    return () => {
      gone = true
    }
  }, [a, b, page])

  const nav = 'rounded-full border border-rule p-1.5 disabled:opacity-40'
  const message =
    state === 'busy' ? 'Comparing…'
    : state === 'failed' ? 'Could not show this page.'
    : state.changed ? 'Differences are marked in the new version.'
    : 'This page looks the same in both.'
  return (
    <section aria-label={tr('Pages side by side')} className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-2xl">{tr('Page by page')}</h2>
        <button aria-label={tr('Previous page')} className={nav} disabled={page === 1} onClick={() => setPage(page - 1)}>
          <ChevronLeft size={16} />
        </button>
        <span className="font-mono text-xs">{tr(`Page ${page} of ${pages}`)}</span>
        <button aria-label={tr('Next page')} className={nav} disabled={page === pages} onClick={() => setPage(page + 1)}>
          <ChevronRight size={16} />
        </button>
        <span role="status" className="text-sm text-ink-2">{tr(message)}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <canvas ref={left} role="img" aria-label={tr(`Original, page ${page}`)} className="h-auto w-full border border-rule bg-white" />
        <canvas ref={right} role="img" aria-label={tr(`New version, page ${page}`)} className="h-auto w-full border border-rule bg-white" />
      </div>
    </section>
  )
}
