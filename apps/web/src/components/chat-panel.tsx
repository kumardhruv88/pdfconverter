'use client'

import { FileText, MessagesSquare, TextQuote, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useT } from '@/i18n'
import { openAiSession, useAiAvailable, type AiSession } from '@/lib/ai'
import { allPages, whereIs, type Doc } from '@/lib/documents'
import { ERRORS } from '@/lib/errors'
import { readPages } from '@/lib/pdfjs'
import { passagesOf, search, type Passage } from '@/lib/search'
import { ChatDemo } from './demos/chat-demo'
import { HowItWorks } from './demos/showcase'
import { DropZone } from './drop-zone'
import { useFiles } from './files-provider'
import { PrivacyBadge } from './privacy-badge'

type Source = { page: number; text: string }
type Turn = { question: string; answer?: string; sources: Source[]; error?: string }

const codeOf = (e: unknown) => (e as { code?: string }).code ?? ''

/** Questions about one PDF. By default it finds passages on this device; a server model is opt-in. */
export function ChatPanel() {
  const { t: tr } = useT()
  const { files, setFiles, addFiles } = useFiles()
  const pdfs = useMemo(() => files.filter((f) => /\.pdf$/i.test(f.name)), [files])
  const file = pdfs[0]
  const aiAvailable = useAiAvailable()
  const [useAi, setUseAi] = useState(false)
  const [docs, setDocs] = useState<Doc[]>([])
  const pages = useMemo(() => (docs.length ? allPages(docs) : null), [docs])
  const [passages, setPassages] = useState<Passage[]>([])
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const session = useRef<AiSession | null>(null)
  const round = useRef(0) // goes up when the document changes: answers of an older round are dropped

  const closeSession = () => {
    round.current++
    void session.current?.close()
    session.current = null
  }

  useEffect(() => {
    let gone = false
    setDocs([])
    setTurns([])
    setError('')
    setBusy(false)
    if (!pdfs.length) return
    setStatus('Reading…')
    const read = async () => {
      const done: Doc[] = []
      for (const f of pdfs) {
        try {
          const p = await readPages(f, (i, n) => !gone && setStatus(`Reading page ${i} of ${n}…`))
          if (gone) return
          if (p.some(Boolean)) done.push({ name: f.name, pages: p })
          else setError(ERRORS.SCAN_NO_TEXT!)
        } catch (e) {
          if (gone) return
          const locked = codeOf(e) === 'PDF_ENCRYPTED'
          setError(locked ? 'This PDF is locked. Use Unlock PDF first, then come back.' : (ERRORS[codeOf(e)] ?? 'Could not read this PDF.'))
        }
      }
      setDocs(done)
      setPassages(passagesOf(allPages(done)))
      setStatus('')
    }
    void read()
    return () => {
      gone = true
      closeSession() // the server's copy of the text goes when the document changes or the page is left
    }
  }, [pdfs])

  async function ask(e: FormEvent) {
    e.preventDefault()
    const q = question.trim()
    if (!q || !pages || busy) return
    const mine = round.current
    setBusy(true)
    setQuestion('')
    let turn: Turn
    try {
      if (useAi) {
        if (!session.current) {
          const opened = await openAiSession(pages)
          if (round.current !== mine) return void opened.close()
          session.current = opened
        }
        const a = await session.current.ask(q)
        turn = { question: q, answer: a.text, sources: a.sources }
      } else {
        turn = { question: q, sources: search(passages, q) }
      }
    } catch (err) {
      if (round.current !== mine) return
      if (codeOf(err) === 'NOT_FOUND') session.current = null // expired: the next question starts a new one
      turn = { question: q, sources: [], error: ERRORS[codeOf(err)] ?? 'That did not work. Try again.' }
    }
    if (round.current !== mine) return
    setTurns((t) => [...t, turn])
    setBusy(false)
  }

  const source = (page: number) => {
    const at = whereIs(docs, page)
    return `${docs.length > 1 ? `${at.name}, ` : ''}${tr('p. {n}', { n: at.page })}`
  }

  return (
    <div className={file ? 'mx-auto max-w-3xl space-y-6' : 'space-y-6'}>
      <div className={file ? '' : 'grid gap-6 lg:grid-cols-[2fr_3fr] [&>button]:h-full'}>
        <DropZone onFiles={addFiles} accept=".pdf" compact={Boolean(file)} />
        {!file && <ChatDemo />}
      </div>
      {file && (
        <ul aria-label={tr('Files')} className="flex flex-wrap gap-2">
          {pdfs.map((f, i) => (
            <li key={i} className="flex min-w-0 max-w-full items-center gap-2 rounded-xl bg-stock px-3 py-1.5 text-sm">
              <FileText aria-hidden size={14} className="shrink-0 text-stock-ink" />
              <span className="truncate font-medium">{f.name}</span>
              <button type="button" aria-label={tr('Remove {name}', { name: f.name })} onClick={() => setFiles(files.filter((x) => x !== f))} className="p-0.5 text-stock-ink hover:text-danger"><X aria-hidden size={14} /></button>
            </li>
          ))}
          {pages && <li className="self-center text-xs text-ink-2">{tr('{n} pages', { n: pages.length })}</li>}
        </ul>
      )}
      {status && <p aria-hidden className="text-sm text-ink-2">{tr(status)}</p>}
      <p role="status" className="sr-only">{status || busy ? tr('Working…') : ''}</p>
      {error && <p role="alert" className="text-danger">{tr(error)}</p>}

      {pages && (
        <>
          {aiAvailable && (
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={useAi}
                className="mt-1"
                onChange={(e) => {
                  setUseAi(e.target.checked)
                  if (e.target.checked) return
                  closeSession()
                  setBusy(false)
                }}
              />
              <span>
                {tr('Write answers with the AI model on the Quire server')}
                <span className="block text-xs text-ink-2">
                  {tr('Sends the document’s text (not the file) to the server. It is deleted when you leave this page, or after a day.')}
                </span>
              </span>
            </label>
          )}
          <ol className="space-y-6" aria-live="polite">
            {turns.map((t, i) => (
              <li key={i} className="animate-settle space-y-3">
                <p className="ml-auto w-fit max-w-[85%] break-words rounded-3xl rounded-br-md bg-accent px-5 py-3 text-on-accent">{t.question}</p>
                {t.error && <p className="text-sm text-danger">{tr(t.error)}</p>}
                {t.answer && <p className="whitespace-pre-line">{tr(t.answer)}</p>}
                {!t.answer && !t.error && (
                  <p className="text-sm text-ink-2">
                    {t.sources.length ? tr('These passages match best:') : tr('None of these words appear in the document. Try other words.')}
                  </p>
                )}
                {t.sources.length > 0 && (
                  <ul className="space-y-2">
                    {t.sources.map((s, k) => (
                      <li key={k} className="panel p-4 leading-relaxed">
                        <span className="mr-2 rounded-md bg-stock px-2 py-0.5 text-xs font-medium text-stock-ink">{source(s.page)}</span>
                        {s.text}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
          <form onSubmit={ask} className="sticky bottom-4 flex items-center gap-3 rounded-full border border-rule bg-sheet py-2 pl-6 pr-2 shadow-lift focus-within:border-accent">
            <label htmlFor="question" className="sr-only">{tr('Your question')}</label>
            <input
              id="question"
              value={question}
              maxLength={2000}
              autoComplete="off"
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={useAi ? tr('Ask about this document') : tr('Search this document with a question or keywords')}
              data-bare
              className="min-w-0 flex-1 bg-transparent py-1.5 outline-none"
            />
            <button disabled={!busy && !question.trim()} aria-disabled={busy} className="shrink-0 press rounded-full bg-accent px-4 py-1.5 text-sm font-medium text-on-accent disabled:opacity-40">
              {busy ? tr('Thinking…') : useAi ? tr('Ask') : tr('Find')}
            </button>
          </form>
        </>
      )}
      <PrivacyBadge local={!useAi} chat />
      {!file && (
        <div className="pt-10">
          <HowItWorks
            steps={[
              { icon: <FileText aria-hidden size={26} strokeWidth={1.75} />, title: 'Add a PDF', summary: 'Its text is read on your device.' },
              { icon: <MessagesSquare aria-hidden size={26} strokeWidth={1.75} />, title: 'Ask in your own words', summary: 'Type a question or a few keywords.' },
              { icon: <TextQuote aria-hidden size={26} strokeWidth={1.75} />, title: 'Check the source', summary: 'Every passage shows the page it comes from.' },
            ]}
          />
        </div>
      )}
    </div>
  )
}
