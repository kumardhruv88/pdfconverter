'use client'

import type { Certificate } from '@quire/pdf-client/certificate'
import { ArrowDown, ArrowUp, Camera, Check, FileText, Trash2, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { useAiAvailable } from '@/lib/ai'
import { ERRORS } from '@/lib/errors'
import { focusSoon } from '@/lib/focus'
import type { ServerOutput } from '@/lib/jobs'
import { findLocked } from '@/lib/pdf-runner'
import { readPages } from '@/lib/pdfjs'
import { stillThere } from '@/lib/pii'
import type { Quad } from '@/lib/page-quad'
import { site } from '@/lib/site'
import { runsLocally, runTool, toFile } from '@/lib/run-tool'
import { defaultsFor, fieldsFor, toOptions } from '@/lib/schema-form'
import { acceptFor, getTool, toolHref, toolStatus, tools, typesForMime } from '@/lib/tools'
import { prepareItems, readImage, type PlacedItem } from '@/lib/overlay-prep'
import { CropEditor, RedactEditor } from './box-editor'
import { CertificatePanel } from './certificate-panel'
import { DropZone } from './drop-zone'
import { BlurEditor } from './images/blur-editor'
import { CropImageEditor } from './images/crop-editor'
import { CutoutEditor } from './images/cutout-editor'
import { PhotoEditor } from './images/photo-editor'
import { LivePreview, LogoPicker, PREVIEWED } from './images/preview'
import { useFiles } from './files-provider'
import { FormEditor, type FormWork } from './form-editor'
import { OptionsForm } from './options-form'
import { OverlayEditor } from './overlay-editor'
import { PageGrid } from './page-grid'
import { PasswordPrompt } from './password-prompt'
import { PhoneLink } from './phone-link'
import { PiiFinder } from './pii-finder'
import { PrivacyBadge } from './privacy-badge'
import { Results } from './results'
import { ScanPages } from './scan-pages'
import { ToolIcon } from './tool-icon'
import { SignEditor, type SignWork } from './sign-editor'

/** Tools with their own page editor. Its result is sent next to the form's options. */
const EDITORS = new Set(['organize', 'crop', 'redact', 'edit', 'sign', 'forms', 'crop-image', 'edit-image', 'remove-background', 'blur-faces'])

const mb = (n: number) => (n < 1_048_576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1_048_576).toFixed(n > 10_485_760 ? 0 : 1)} MB`)

/** One workspace layout for every tool: Files | Options+action, then Result (docs/07 §4.2). */
export function ToolWorkspace({ toolId }: { toolId: string }) {
  const { t: tr } = useT()
  const tool = getTool(toolId)!
  const router = useRouter()
  const { files, setFiles, addFiles } = useFiles()
  const fields = useMemo(() => fieldsFor(tool.options), [tool])
  const [values, setValues] = useState(() => defaultsFor(fields))
  const [progress, setProgress] = useState<{ pct: number; stage: string } | null>(null)
  const [outputs, setOutputs] = useState<ServerOutput[]>([])
  const [warning, setWarning] = useState('')
  const [found, setFound] = useState<string[]>([]) // personal data picked for redaction
  const [certificate, setCertificate] = useState<Certificate | null>(null)
  const [sealed, setSealed] = useState(false) // the result has a digital signature
  const [useAi, setUseAi] = useState(false)
  const aiAvailable = useAiAvailable()
  const [error, setError] = useState<string | null>(null)
  // files waiting for a password; rerun = the user had already pressed the button
  const [locked, setLocked] = useState<{ files: File[]; rerun: boolean }>({ files: [], rerun: false })
  const status = toolStatus(tool)
  const ready = status === 'ready'
  const ordered = tool.multiFile === 'ordered'
  const [url, setUrl] = useState('')
  const address = url.trim() && (/^[a-z]+:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`)
  const [extra, setExtra] = useState<Record<string, unknown>>({})
  const onGrid = useCallback((order: number[], rotations: number[], sources: number[]) => setExtra({ order, rotations, sources }), [])
  const onCrop = useCallback((box: unknown) => setExtra({ box }), [])
  const onBoxes = useCallback((boxes: unknown[]) => setExtra(boxes.length ? { boxes } : {}), [])
  const onItems = useCallback((items: PlacedItem[]) => setExtra({ items }), [])
  const onPicture = useCallback((work: object) => setExtra(work as Record<string, unknown>), [])
  const onSign = useCallback((work: SignWork) => setExtra(work), [])
  const onForm = useCallback((work: FormWork) => setExtra(work), [])
  const onCorners = useCallback((corners: (Quad | null)[]) => setExtra({ corners }), [])
  const ai = tool.id === 'summarize' && aiAvailable && useAi
  const local = runsLocally(tool, { ...values, useAi: ai })

  // signatures from others: `request` prepares the file, `rest` are the people who sign after this one
  const asking = tool.id === 'sign' && Boolean(extra.request)
  const rest = (extra.rest as string[] | undefined) ?? []
  const maySeal = tool.id === 'sign' && !asking && !rest.length

  const onGridLocked = useCallback((file: File) => setLocked({ files: [file], rerun: false }), [])
  // a file the user removed no longer needs its password
  const waiting = locked.files.filter((f) => files.includes(f))

  const editor = EDITORS.has(tool.id)
  const several = tool.id === 'organize' // its grid takes pages of many files
  const inputs = editor && !several ? files.slice(0, 1) : files // the other page editors show one document
  const list = useRef<HTMLElement>(null)
  const result = useRef<HTMLHeadingElement>(null)
  const [spoken, setSpoken] = useState('')

  // a result belongs to the files and options it was made with
  useEffect(() => {
    setOutputs([])
    setWarning('')
  }, [files, values, extra, certificate, useAi, found, url])
  useEffect(() => {
    if (outputs.length) result.current?.focus()
  }, [outputs])

  const removeFile = (i: number) => {
    setFiles(files.filter((_, k) => k !== i))
    focusSoon(list.current, '[data-remove]', i)
  }
  const move = (i: number, d: -1 | 1) => {
    const next = [...files]
    const j = i + d
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    setFiles(next)
    setSpoken(`${next[j]!.name}: ${j + 1} / ${next.length}`)
  }

  async function run(input: File[]) {
    setError(null)
    setLocked({ files: [], rerun: false })
    setOutputs([])
    setWarning('')
    setProgress({ pct: 0, stage: 'Starting' })
    try {
      const options: Record<string, unknown> = { ...toOptions(fields, values), ...extra }
      if (ai) options.useAi = true
      delete options.rest
      if (maySeal && certificate) options.certificate = certificate
      if (found.length) options.terms = [...new Set([...((options.terms as string[] | undefined) ?? []), ...found])]
      if (tool.id === 'remove-background' && options.background !== 'colour') delete options.color
      if (tool.id === 'watermark' && options.logo) {
        const { bytes, format } = await readImage(options.logo as File)
        options.logo = { bytes, format }
      }
      if (options.items) options.items = await prepareItems(options.items as PlacedItem[])
      if (tool.id === 'redact' && !options.terms && !options.regex && !options.boxes) {
        throw Object.assign(new Error(), { code: 'NOTHING_MARKED' })
      }
      const result = await runTool(tool, input, options, (pct, stage) => setProgress({ pct, stage }), input.length ? undefined : address)
      if (tool.id === 'redact' && Array.isArray(options.terms)) {
        const left = await leftAfterRedaction(result[0]!, options.terms as string[])
        if (!left) setWarning('The result could not be double-checked on this device. Open it and search for the removed words before you share it.')
        else if (left.length) setWarning(`Still readable after redaction: ${left.join(', ')}. Draw a box over each one and run it again.`)
      }
      setSealed(Boolean(options.certificate))
      setOutputs(result)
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
            : 'Something went wrong on the server. Please try again.'), // translated where it is shown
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
    if (locked.rerun && !rest.length) void run(editor && !several ? next.slice(0, 1) : next)
    focusSoon(list.current)
  }

  function continueWith(nextId: string) {
    setFiles(outputs.map(toFile))
    router.push(toolHref(nextId))
  }

  // tools that can take over the result: one kind of file, PDF or pictures
  const kinds = new Set(outputs.map((o) => typesForMime(o.mime)[0]))
  const [kind] = kinds.size === 1 ? kinds : []
  const nextTools = (kind === 'pdf' || kind === 'image') && !sealed && !asking && !rest.length ? tools.filter((t) => t.id !== tool.id && t.accepts.includes(kind) && toolStatus(t) === 'ready') : []
  const minFiles = ordered && tool.id === 'merge' ? 2 : 1
  const takesUrl = tool.accepts.includes('url')
  const needsModel = tool.id === 'translate' && aiAvailable === false
  const canRun = ready && !needsModel && (files.length >= minFiles || (takesUrl && address !== '')) && !progress && !waiting.length

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <p role="status" className="sr-only">{progress ? tr('Working…') : outputs.length ? tr('Done.') : spoken}</p>
      <section ref={list} tabIndex={-1} aria-label={tr('Files')} inert={Boolean(progress)} className="space-y-3">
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
          <ul className="divide-y divide-rule panel">
            {files.map((f, i) => (
              <li key={fileKey(f)} className="flex items-center gap-3 px-4 py-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stock text-stock-ink">{f.type.startsWith('image/') ? <Thumb file={f} /> : <FileText aria-hidden size={18} />}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
                <span className="shrink-0 tabular-nums text-xs text-ink-2">{mb(f.size)}</span>
                {ordered && (
                  <>
                    <button aria-label={tr('Move {name} up', { name: f.name })} onClick={() => move(i, -1)} className="p-1 text-ink-2 hover:text-ink">
                      <ArrowUp size={16} />
                    </button>
                    <button aria-label={tr('Move {name} down', { name: f.name })} onClick={() => move(i, 1)} className="p-1 text-ink-2 hover:text-ink">
                      <ArrowDown size={16} />
                    </button>
                  </>
                )}
                <button
                  aria-label={tr('Remove {name}', { name: f.name })}
                  data-remove
                  onClick={() => removeFile(i)}
                  className="p-1 text-ink-2 hover:text-danger"
                >
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {editor && !several && files.length > 1 && <p className="text-sm text-ink-2">{tr('This tool works on one file at a time, the first in the list.')}</p>}
        {takesUrl && files.length === 0 && (
          <div className="panel p-4">
            <label htmlFor="source-url" className="mb-1 block text-sm font-medium">{tr('Web page address')}</label>
            <input
              id="source-url"
              type="url"
              inputMode="url"
              autoComplete="off"
              maxLength={2000}
              placeholder="https://example.com/article"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full rounded-xl border border-rule bg-paper px-3 py-2 outline-none focus:border-accent"
            />
            <p className="mt-2 text-xs text-ink-2">
              {tr('Public pages only. Scripts are not run, so pages that build themselves with JavaScript come out empty or incomplete.')}
            </p>
          </div>
        )}
        {editor && ready && files[0] ? (
          <PageEditor key={several ? 'grid' : fileKey(files[0])} id={tool.id} file={files[0]} files={files} onAdd={addFiles} onLocked={onGridLocked} {...{ onGrid, onCrop, onBoxes, onItems, onSign, onForm, onPicture, values }} />
        ) : (
          <DropZone onFiles={addFiles} accept={acceptFor(tool)} multiple={tool.multiFile !== 'none'} compact={files.length > 0} />
        )}
        {PREVIEWED.has(tool.id) && files[0] && <LivePreview id={tool.id} file={files[0]} options={{ ...values, ...extra }} />}
        {tool.id === 'scan-to-pdf' && files.length > 0 && <ScanPages files={files} onChange={onCorners} />}
        {tool.id === 'scan-to-pdf' && (
          <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-accent py-2.5 text-on-accent focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
            <Camera aria-hidden size={18} /> {files.length ? tr('Photograph the next page') : tr('Photograph a page')}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []))
                e.target.value = ''
              }}
            />
          </label>
        )}
        {tool.id === 'scan-to-pdf' && site.apiUrl && <PhoneLink onPicture={(f) => addFiles([f])} />}
        {tool.id === 'redact' && ready && files[0] && <PiiFinder key={`pii-${fileKey(files[0])}`} file={files[0]} onPick={setFound} />}
        {files.length > 0 && (
          <button onClick={() => { setFiles([]); focusSoon(list.current) }} className="flex items-center gap-1 py-1 text-xs text-ink-2 hover:text-danger">
            <Trash2 size={12} /> {tr('Clear all')}
          </button>
        )}
      </section>

      <aside aria-label={tr('Options')} className="space-y-5 panel p-5 lg:sticky lg:top-24 lg:self-start">
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault() // the browser has checked the options and pointed at a wrong one
            if (canRun) void run(inputs)
          }}
        >
        <div inert={Boolean(progress)} className="space-y-5">
        <OptionsForm fields={fields} values={values} onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} />
        {(tool.id === 'watermark-image' || tool.id === 'watermark') && <LogoPicker logo={extra.logo as File | undefined} onChange={(logo) => setExtra(logo ? { logo } : {})} />}
        {maySeal && files.length > 0 && <CertificatePanel onChange={setCertificate} />}
        {tool.id === 'summarize' && aiAvailable && (
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} />
            <span>
              {tr('Write it with the AI model on the Quire server')}
              <span className="block text-xs text-ink-2">{tr('Sends the text of the document, not the file.')}</span>
            </span>
          </label>
        )}
        {tool.id === 'summarize' && !ai && <p className="text-xs text-ink-2">{tr('Picks the key sentences word for word, with page numbers.')}</p>}
        </div>
        {ready && needsModel && (
          <p className="rounded-xl bg-paper p-3 text-sm text-ink-2">
            {tr('Translating needs an AI model on the Quire server, and this one has none. Whoever runs the server can add a free local model.')}
          </p>
        )}
        <PrivacyBadge local={local} />
        {ready ? (
          <button
            type="submit"
            disabled={!canRun && !progress}
            aria-disabled={Boolean(progress)} // stays focusable while it works
            className="w-full press rounded-full bg-accent py-2.5 font-medium text-on-accent disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:opacity-60"
          >
            {progress ? `${tr(progress.stage)}… ${Math.round(progress.pct * 100)}%` : (asking ? tr('Prepare the file') : tr(tool.name))}
          </button>
        ) : (
          <p className="rounded-xl bg-paper p-3 text-sm text-ink-2">
            {status === 'needs-server'
              ? tr('This tool runs on the Quire server, which this deployment has not configured.')
              : `This tool is being built (roadmap phase ${tool.phase}).`}
          </p>
        )}
        {progress && (
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-stock">
            <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.max(4, progress.pct * 100)}%` }} />
          </div>
        )}
        {ready && !canRun && !progress && files.length < minFiles && <p className="text-xs text-ink-2">{minFiles === 2 ? tr('Add at least 2 files to start.') : takesUrl ? tr('Add an address or an .html file to start.') : tr('Add a file to start.')}</p>}
        {error && <p role="alert" className="text-sm text-danger">{tr(error)}</p>}
        </form>
      </aside>

      {outputs.length > 0 && (
        <section aria-label={tr('Result')} className="panel animate-settle space-y-5 p-6 sm:p-8 lg:col-span-2">
          <h2 ref={result} tabIndex={-1} className="flex items-center gap-3 font-display text-4xl leading-none">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-[#d0f4e1] text-ok"><Check aria-hidden size={24} strokeWidth={2.5} /></span>
            {tr('Done.')}
          </h2>
          {warning && <p role="alert" className="break-words text-danger">{tr(warning)}</p>}
          {sealed && <p className="text-sm text-ink-2">{tr('Digitally signed. Changing this file in any way, also with another tool here, breaks the signature.')}</p>}
          {asking && <SendOn names={(extra.request as { signers: { name: string }[] }).signers.map((s) => s.name)} />}
          {Boolean(extra.answer) && (rest.length ? <SendOn names={rest} /> : <p>{tr('Everyone has signed. Send the finished file to all of them.')}</p>)}
          <Results outputs={outputs} zipName={`quire_${tool.id}_${outputs.length}-files`} before={tool.id === 'compress-image' || tool.id === 'compress' ? files.map((f) => f.size) : undefined} />
          {tool.id === 'summarize' && <TextPreview output={outputs[0]!} />}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {nextTools.length > 0 && <span className="text-ink-2">{tr('Continue with')}</span>}
            {nextTools.map((t) => (
              <button key={t.id} onClick={() => continueWith(t.id)} data-stock={t.category} className="flex items-center gap-2 rounded-full bg-stock px-3.5 py-1.5 font-medium text-stock-ink hover:shadow-sheet">
                <ToolIcon id={t.id} size={16} /> {tr(t.name)}
              </button>
            ))}
            <Link href="/" className="ml-auto text-ink-2 hover:text-ink">
              {tr('Start over')}
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}

function Thumb({ file }: { file: File }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const made = URL.createObjectURL(file)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [file])
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt="" onError={() => setUrl('')} className="h-10 w-10 rounded-xl object-cover" /> : <FileText aria-hidden size={18} />
}

/** What to do with a file that others still have to sign. */
function SendOn({ names }: { names: string[] }) {
  const { t: tr } = useT()
  return (
    <div className="max-w-2xl space-y-1">
      <p>{tr('Now send this file to {name}, for example by email.', { name: names[0]! })}</p>
      <p className="text-sm text-ink-2">
        {tr('They open it at {url}, which shows them where to sign.', { url: `${window.location.origin}${toolHref('sign')}` })}{' '}
        {names.length > 1 && tr('Everyone signs the same file, one after the other: {names}.', { names: names.join(', ') })}
      </p>
    </div>
  )
}

/** The server already checks its own work. Look again here, with a different PDF library. */
async function leftAfterRedaction(output: ServerOutput, terms: string[]): Promise<string[] | null> {
  try {
    return stillThere(await readPages(toFile(output)), terms)
  } catch {
    return null
  }
}

function TextPreview({ output }: { output: ServerOutput }) {
  return (
    <div className="max-w-3xl whitespace-pre-wrap panel p-5 leading-relaxed">
      {new TextDecoder().decode(output.bytes).replace(/^#.*\n+/, '')}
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
  files: File[]
  onAdd: (files: File[]) => void
  onLocked: (file: File) => void
  onGrid: (order: number[], rotations: number[], sources: number[]) => void
  onCrop: (box: unknown) => void
  onBoxes: (boxes: unknown[]) => void
  onItems: (items: PlacedItem[]) => void
  onSign: (work: SignWork) => void
  onForm: (work: FormWork) => void
  onPicture: (work: object) => void
  values: Record<string, unknown>
}

function PageEditor({ id, file, files, onAdd, onLocked, onGrid, onCrop, onBoxes, onItems, onSign, onForm, onPicture, values }: EditorProps) {
  if (id === 'crop-image') return <CropImageEditor file={file} onChange={onPicture} />
  if (id === 'edit-image') return <PhotoEditor file={file} onChange={onPicture} />
  if (id === 'blur-faces') return <BlurEditor file={file} look={values.look === 'pixels' ? 'pixels' : 'blur'} onChange={onPicture} />
  if (id === 'remove-background') {
    const background = values.background === 'white' ? '#ffffff' : values.background === 'colour' ? String(values.color) : undefined
    return <CutoutEditor file={file} background={background} onChange={onPicture} />
  }
  if (id === 'organize') return <PageGrid files={files} onChange={onGrid} onLocked={onLocked} onAdd={onAdd} />
  if (id === 'forms') return <FormEditor file={file} onLocked={onLocked} onChange={onForm} />
  if (id === 'crop') return <CropEditor file={file} onLocked={onLocked} onChange={onCrop} />
  if (id === 'redact') return <RedactEditor file={file} onLocked={onLocked} onChange={onBoxes} />
  if (id === 'sign') return <SignEditor file={file} onLocked={onLocked} onChange={onSign} />
  return <OverlayEditor kind="edit" file={file} onLocked={onLocked} onChange={onItems} />
}
