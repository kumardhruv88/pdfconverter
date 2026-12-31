'use client'

import { waitingFor, type SignAnswer, type SignRequest } from '@quire/pdf-client/sign-request'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useT } from '@/i18n'
import type { PlacedItem } from '@/lib/overlay-prep'
import { readSignRequest } from '@/lib/pdfjs'
import { OverlayEditor } from './overlay-editor'
import { RequestEditor } from './request-editor'

/** `rest`: who still has to sign after this person. */
export type SignWork = { items?: PlacedItem[]; request?: SignRequest; answer?: SignAnswer; rest?: string[] }
type Props = { file: File; onLocked: (file: File) => void; onChange: (work: SignWork) => void }

/** Sign a document, ask others to sign it, or answer such a request. */
export function SignEditor({ file, onLocked, onChange }: Props) {
  const { t } = useT()
  const [request, setRequest] = useState<SignRequest | null | undefined>() // undefined: still looking
  const [others, setOthers] = useState(false)

  useEffect(() => {
    let gone = false
    void readSignRequest(file).then((r) => !gone && setRequest(r && waitingFor(r).length ? r : null))
    return () => {
      gone = true
    }
  }, [file])
  const onItems = useCallback((items: PlacedItem[]) => onChange({ items }), [onChange])

  if (request === undefined) return <p className="text-sm text-ink-2">{t('Rendering page…')}</p>
  if (request) return <AnswerEditor {...{ file, onLocked, onChange, request }} />
  return (
    <div className="space-y-4">
      <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <legend className="sr-only">{t('Who signs?')}</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="who-signs" checked={!others} onChange={() => setOthers(false)} /> {t('I sign it myself')}
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="who-signs" checked={others} onChange={() => setOthers(true)} /> {t('I ask others to sign')}
        </label>
      </fieldset>
      {others ? <RequestEditor {...{ file, onLocked, onChange }} /> : <OverlayEditor kind="sign" file={file} onLocked={onLocked} onChange={onItems} />}
    </div>
  )
}

function AnswerEditor({ file, onLocked, onChange, request }: Props & { request: SignRequest }) {
  const { t } = useT()
  const waiting = request.signers.flatMap((s, i) => (s.signed ? [] : [{ name: s.name, i }]))
  const [me, setMe] = useState<number | null>(waiting.length === 1 ? waiting[0]!.i : null)

  const asked = useMemo(
    () => (me === null ? null : { name: request.signers[me]!.name, places: request.places.flatMap((p, id) => (p.signer === me ? [{ ...p, id }] : [])) }),
    [request, me],
  )
  const onItems = useCallback(
    (items: PlacedItem[]) => {
      if (me === null) return
      const filled = [...new Set(items.flatMap((it) => (it.place === undefined || (it.type === 'text' && !it.text.trim()) ? [] : [it.place])))]
      onChange({ items, answer: { signer: me, filled }, rest: request.signers.flatMap((s, i) => (s.signed || i === me ? [] : [s.name])) })
    },
    [me, request, onChange],
  )

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-[10px] border border-rule bg-sheet p-4">
        <p className="font-medium">{t('Someone asks you to sign this')}</p>
        {request.message && <blockquote className="whitespace-pre-wrap break-words border-l-2 border-accent pl-3 text-sm">{request.message}</blockquote>}
        <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <legend className="mb-1 text-ink-2">{t('Who are you?')}</legend>
          {request.signers.map((s, i) => (
            <label key={i} className="flex min-w-0 items-center gap-2 break-words">
              <input type="radio" name="signer" checked={me === i} disabled={s.signed} onChange={() => { onChange({}); setMe(i) }} />
              {s.signed ? t('{name} (has signed)', { name: s.name }) : s.name}
            </label>
          ))}
        </fieldset>
        <p className="text-xs text-ink-2">{t('Read the whole document before you sign. Quire does not check who opened this file.')}</p>
      </div>
      {asked && <OverlayEditor key={me} kind="sign" file={file} onLocked={onLocked} onChange={onItems} asked={asked} />}
    </div>
  )
}
