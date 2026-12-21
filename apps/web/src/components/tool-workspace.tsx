'use client'

import { ArrowDown, ArrowUp, Download, FileText, Trash2, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { runServerTool, type ServerOutput } from '@/lib/jobs'
import { findLocked, runClientTool } from '@/lib/pdf-runner'
import { pdfToImages } from '@/lib/pdfjs'
import { defaultsFor, fieldsFor, toOptions } from '@/lib/schema-form'
import { acceptFor, getTool, runsInBrowser, toolHref, toolStatus, tools } from '@/lib/tools'
import { prepareItems, type PlacedItem } from '@/lib/overlay-prep'
import { zipOutputs } from '@/lib/zip'
import { CropEditor, RedactEditor } from './box-editor'
import { DropZone } from './drop-zone'
import { useFiles } from './files-provider'
import { OptionsForm } from './options-form'
import { OverlayEditor } from './overlay-editor'
import { PageGrid } from './page-grid'
import { PasswordPrompt } from './password-prompt'
import { PrivacyBadge } from './privacy-badge'

/** Error codes (docs/06) -> human copy. */
const ERRORS: Record<string, string> = {
  PDF_ENCRYPTED: 'This PDF is protected and could not be opened.',
  WRONG_PASSWORD: 'That password is not correct.',
  PDF_CORRUPT: 'This PDF looks damaged. Try Repair PDF first.',
  VALIDATION_ERROR: 'Some options are invalid. Check the values and try again.',
  UNSUPPORTED_TYPE: 'This file type is not supported by this tool.',
  FILE_TOO_LARGE: 'This file is too large for the server. Try compressing or splitting it first.',
  TOO_MANY_PAGES: 'This document has too many pages for this tool.',
  RATE_LIMITED: 'Too many requests. Wait a minute and try again.',
  QUEUE_FULL: 'The server is busy. Try again in a minute.',
  ENGINE_TIMEOUT: 'This took too long and was stopped. Try a smaller file.',
  ENGINE_UNAVAILABLE: 'This tool is not available on the server right now.',
  CONNECTION_LOST: 'Lost the connection to the server. Try again.',
  NO_SERVER: 'This tool needs the Quire server, which is not configured in this build.',
  LANGUAGE_UNAVAILABLE: 'One of the chosen languages is not installed on the server. Pick another.',
  OCR_REQUIRED: 'This looks like a scan, and this server cannot read text from images.',
  NO_TEXT: 'No text was found in this PDF.',
  PDFA_FAILED: 'This PDF uses features that PDF/A does not allow, so it could not be converted at this level.',
  NOTHING_TO_REDACT: 'None of those words were found, so nothing was removed.',
  REDACTION_INCOMPLETE: 'Some of the text could not be removed safely, so no file was created.',
  NOTHING_MARKED: 'Draw a box or enter the words to remove first.',
  NOTHING_PLACED: 'Add something to the page first.',
  NO_IMAGES: 'No embedded images were found in this PDF. Try the “pages” mode instead.',
}

async function runAny(tool: ReturnType<typeof getTool> & object, files: File[], options: Record<string, unknown>,
  progress: (pct: number, stage: string) => void): Promise<ServerOutput[]> {
  if (tool.id === 'pdf-to-jpg') {
    if (options.mode === 'extract') return runServerTool(tool.id, files, options, progress)
    const out: ServerOutput[] = []
    for (const f of files) out.push(...(await pdfToImages(f, options as { dpi?: number; format?: 'jpg' | 'png' }, progress)))
    return out
  }
  return runsInBrowser(tool) ? runClientTool(tool.id, files, options, progress) : runServerTool(tool.id, files, options, progress)
}

/** Tools with their own page editor. Its result is sent next to the form's options. */
const EDITORS = new Set(['organize', 'crop', 'redact', 'edit', 'sign'])

const mb = (n: number) => `${(n / 1_048_576).toFixed(n > 10_485_760 ? 0 : 1)} MB`

/** One workspace layout for every tool: Files | Options+action, then Result (docs/07 §4.2). */
export function ToolWorkspace({ toolId }: { toolId: string }) {
  const tool = getTool(toolId)!
  const router = useRouter()
  const { files, setFiles, addFiles } = useFiles()
  const fields = useMemo(() => fieldsFor(tool.options), [tool])
  const [values, setValues] = useState(() => defaultsFor(fields))
  const [progress, setProgress] = useState<{ pct: number; stage: string } | null>(null)
  const [outputs, setOutputs] = useState<(ServerOutput & { url: string })[]>([])
  const [error, setError] = useState<string | null>(null)
  // files waiting for a password; rerun = the user had already pressed the button
  const [locked, setLocked] = useState<{ files: File[]; rerun: boolean }>({ files: [], rerun: false })
  const status = toolStatus(tool)
  const ready = status === 'ready'
  const ordered = tool.multiFile === 'ordered'
  const [extra, setExtra] = useState<Record<string, unknown>>({})
  const onGrid = useCallback((order: number[], rotations: number[]) => setExtra({ order, rotations }), [])
  const onCrop = useCallback((box: unknown) => setExtra({ box }), [])
  const onBoxes = useCallback((boxes: unknown[]) => setExtra(boxes.length ? { boxes } : {}), [])
  const onItems = useCallback((items: PlacedItem[]) => setExtra({ items }), [])
  // Extracting embedded images is the one mode of a browser tool that uploads the file
  const local = runsInBrowser(tool) && !(tool.id === 'pdf-to-jpg' && values.mode === 'extract')

  const onGridLocked = useCallback((file: File) => setLocked({ files: [file], rerun: false }), [])
  // a file the user removed no longer needs its password
  const waiting = locked.files.filter((f) => files.includes(f))

  useEffect(() => () => outputs.forEach((o) => URL.revokeObjectURL(o.url)), [outputs])

  const move = (i: number, d: -1 | 1) => {
    const next = [...files]
    const j = i + d
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    setFiles(next)
  }

  async function run(input: File[]) {
    setError(null)
    setLocked({ files: [], rerun: false })
    setOutputs([])
    setProgress({ pct: 0, stage: 'Starting' })
    try {
      const options: Record<string, unknown> = { ...toOptions(fields, values), ...extra }
      if (options.items) options.items = await prepareItems(options.items as PlacedItem[])
      if (tool.id === 'redact' && !options.terms && !options.regex && !options.boxes) {
        throw Object.assign(new Error(), { code: 'NOTHING_MARKED' })
      }
      const result = await runAny(tool, input, options, (pct, stage) => setProgress({ pct, stage }))
      setOutputs(result.map((o) => ({ ...o, url: URL.createObjectURL(new Blob([o.bytes as BlobPart], { type: o.mime })) })))
    } catch (e) {
      const code = (e as { code?: string }).code ?? ''
      if (code === 'PDF_ENCRYPTED') {
        const found = await findLocked(input).catch(() => [])
        if (found.length) {
          // Organize without a page order yet: show the pages first instead of re-running
          const nothingPlanned = tool.id === 'organize' && !(extra.order as unknown[] | undefined)?.length
          setLocked({ files: found, rerun: !nothingPlanned })
          return
        }
      }
      setError(
        ERRORS[code] ??
          (local
            ? 'Something went wrong while processing. Your file never left this device.'
            : 'Something went wrong on the server. Please try again.'),
      )
    } finally {
      setProgress(null)
    }
  }

  function onUnlocked(original: File, unlocked: File) {
    const next = files.map((f) => (f === original ? unlocked : f))
    const rest = waiting.filter((f) => f !== original)
    setFiles(next)
    setLocked({ files: rest, rerun: locked.rerun })
    if (locked.rerun && !rest.length) void run(next)
  }

  function continueWith(nextId: string) {
    setFiles(outputs.map((o) => new File([o.bytes as BlobPart], o.name, { type: o.mime })))
    router.push(toolHref(nextId))
  }

  const pdfResults = outputs.length > 0 && outputs.every((o) => o.mime === 'application/pdf')
  const nextTools = pdfResults ? tools.filter((t) => t.id !== tool.id && t.accepts.includes('pdf') && toolStatus(t) === 'ready') : []
  const downloadAll = () => {
    const url = URL.createObjectURL(zipOutputs(outputs))
    const a = Object.assign(document.createElement('a'), { href: url, download: `quire_${tool.id}_${outputs.length}-files.zip` })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  const minFiles = ordered && tool.id === 'merge' ? 2 : 1
  const canRun = ready && files.length >= minFiles && !progress && !waiting.length

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <section aria-label="Files" className="space-y-3">
        {waiting[0] && (
          <PasswordPrompt
            key={`${waiting[0].name}-${waiting.length}`}
            file={waiting[0]}
            remaining={waiting.length - 1}
            onUnlocked={(unlocked) => onUnlocked(waiting[0]!, unlocked)}
            onCancel={() => setLocked({ files: [], rerun: false })}
          />
        )}
        {files.length > 0 && (
          <ul className="divide-y divide-rule rounded-[10px] border border-rule bg-sheet">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center gap-3 px-4 py-3">
                <FileText aria-hidden size={18} className="text-ink-2" />
                <span className="flex-1 truncate">{f.name}</span>
                <span className="font-mono text-xs text-ink-2">{mb(f.size)}</span>
                {ordered && (
                  <>
                    <button aria-label={`Move ${f.name} up`} onClick={() => move(i, -1)} className="p-1 text-ink-2 hover:text-ink">
                      <ArrowUp size={16} />
                    </button>
                    <button aria-label={`Move ${f.name} down`} onClick={() => move(i, 1)} className="p-1 text-ink-2 hover:text-ink">
                      <ArrowDown size={16} />
                    </button>
                  </>
                )}
                <button
                  aria-label={`Remove ${f.name}`}
                  onClick={() => setFiles(files.filter((_, k) => k !== i))}
                  className="p-1 text-ink-2 hover:text-danger"
                >
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {EDITORS.has(tool.id) && ready && files[0] ? (
          <PageEditor key={fileKey(files[0])} id={tool.id} file={files[0]} onLocked={onGridLocked} {...{ onGrid, onCrop, onBoxes, onItems }} />
        ) : (
          <DropZone onFiles={addFiles} accept={acceptFor(tool)} multiple={tool.multiFile !== 'none'} compact={files.length > 0} />
        )}
        {files.length > 0 && (
          <button onClick={() => setFiles([])} className="flex items-center gap-1 text-xs text-ink-2 hover:text-danger">
            <Trash2 size={12} /> Clear all
          </button>
        )}
      </section>

      <aside aria-label="Options" className="space-y-5 rounded-[10px] border border-rule bg-sheet p-5 lg:sticky lg:top-6 lg:self-start">
        <OptionsForm fields={fields} values={values} onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} />
        <PrivacyBadge local={local} />
        {ready ? (
          <button
            onClick={() => void run(files)}
            disabled={!canRun}
            className="w-full rounded-full bg-ink py-2.5 text-paper disabled:cursor-not-allowed disabled:opacity-40"
          >
            {progress ? `${progress.stage}… ${Math.round(progress.pct * 100)}%` : `${tool.name} →`}
          </button>
        ) : (
          <p className="rounded-md bg-paper p-3 text-sm text-ink-2">
            {status === 'needs-server'
              ? 'This tool runs on the Quire server, which this deployment has not configured.'
              : `This tool is being built (roadmap phase ${tool.phase}).`}
          </p>
        )}
        {ready && files.length < minFiles && <p className="text-xs text-ink-2">Add {minFiles === 2 ? 'at least 2 files' : 'a file'} to start.</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </aside>

      {outputs.length > 0 && (
        <section aria-label="Result" className="animate-settle space-y-4 lg:col-span-2">
          <h2 className="font-display text-3xl">Done.</h2>
          {outputs.length > 1 && (
            <button onClick={downloadAll} className="inline-flex items-center gap-2 rounded-full border border-ink px-4 py-2">
              <Download size={16} /> Download all ({outputs.length} files, .zip)
            </button>
          )}
          {outputs[0]?.note && <p className="text-sm text-ink-2">{outputs[0].note}</p>}
          <ul className="space-y-2">
            {outputs.map((o) => (
              <li key={o.name}>
                <a href={o.url} download={o.name} className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-paper">
                  <Download size={16} /> {o.name} <span className="font-mono text-xs opacity-70">{mb(o.bytes.byteLength)}</span>
                </a>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {nextTools.length > 0 && <span className="text-ink-2">Continue with</span>}
            {nextTools.map((t) => (
              <button key={t.id} onClick={() => continueWith(t.id)} className="rounded-full border border-rule px-3 py-1 hover:border-ink-2">
                {t.name}
              </button>
            ))}
            <Link href="/" className="ml-auto text-ink-2 hover:text-ink">
              Start over
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}

// a new File object (another document, or its unlocked copy) starts a fresh editor
const keys = new WeakMap<File, number>()
let lastKey = 0
function fileKey(file: File): number {
  if (!keys.has(file)) keys.set(file, ++lastKey)
  return keys.get(file)!
}

type EditorProps = {
  id: string
  file: File
  onLocked: (file: File) => void
  onGrid: (order: number[], rotations: number[]) => void
  onCrop: (box: unknown) => void
  onBoxes: (boxes: unknown[]) => void
  onItems: (items: PlacedItem[]) => void
}

function PageEditor({ id, file, onLocked, onGrid, onCrop, onBoxes, onItems }: EditorProps) {
  if (id === 'organize') return <PageGrid file={file} onChange={onGrid} onLocked={onLocked} />
  if (id === 'crop') return <CropEditor file={file} onLocked={onLocked} onChange={onCrop} />
  if (id === 'redact') return <RedactEditor file={file} onLocked={onLocked} onChange={onBoxes} />
  return <OverlayEditor kind={id === 'sign' ? 'sign' : 'edit'} file={file} onLocked={onLocked} onChange={onItems} />
}
