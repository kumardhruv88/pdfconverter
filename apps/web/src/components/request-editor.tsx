'use client'

import { MAX_MESSAGE, MAX_NAME, MAX_SIGNERS, type Place, type PlaceKind, type SignRequest } from '@quire/pdf-client/sign-request'
import { Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import type { Box } from '@/lib/boxes'
import { focusSoon } from '@/lib/focus'
import { PLACE_LABELS } from '@/lib/sign-places'
import { Movable, Nudge, PageStage } from './page-stage'

type Props = { file: File; onLocked: (file: File) => void; onChange: (work: { request: SignRequest }) => void }
type Person = { id: number; name: string }
type Placed = Omit<Place, 'signer'> & { id: number; person: number }

const SIZES: Record<PlaceKind, { w: number; h: number }> = { signature: { w: 0.3, h: 0.06 }, name: { w: 0.3, h: 0.03 }, date: { w: 0.18, h: 0.03 } }
const KINDS: { kind: PlaceKind; label: string }[] = [
  { kind: 'signature', label: 'Signature' },
  { kind: 'name', label: 'Name' },
  { kind: 'date', label: 'Date' },
]
/** On white paper; the name in each box says the same as its colour. */
const COLOURS = ['#1b2a6b', '#a13d10', '#1f6b3a', '#7a1f7a', '#0b6472', '#9b1c3f']
const field = 'w-full rounded-md border border-rule bg-paper px-3 py-2 text-sm outline-none focus:border-accent'

/** Choose who signs, and where. */
export function RequestEditor({ file, onLocked, onChange }: Props) {
  const { t } = useT()
  const [people, setPeople] = useState<Person[]>([{ id: 1, name: '' }])
  const [active, setActive] = useState(1)
  const [message, setMessage] = useState('')
  const [places, setPlaces] = useState<Placed[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const nextId = useRef(2)
  const list = useRef<HTMLUListElement>(null)
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    onChange({
      request: {
        v: 1,
        message: message.trim(),
        signers: people.map((p) => ({ name: p.name.trim() })),
        places: places.map(({ id: _id, person, ...p }) => ({ ...p, signer: people.findIndex((s) => s.id === person) })),
      },
    })
  }, [people, message, places, onChange])

  const nameOf = (id: number) => {
    const i = people.findIndex((p) => p.id === id)
    return people[i]?.name.trim() || t('Person {n}', { n: i + 1 })
  }
  const colourOf = (id: number) => COLOURS[people.findIndex((p) => p.id === id) % COLOURS.length]!
  const change = (id: number, b: Box) => setPlaces((l) => l.map((p) => (p.id === id ? { ...p, x: b.x, y: b.y, w: b.w, h: b.h } : p)))
  const removePlace = (id: number) => {
    setPlaces((l) => l.filter((p) => p.id !== id))
    setSelected(null)
    focusSoon(stage.current)
  }
  const removePerson = (id: number, i: number) => {
    const left = people.filter((p) => p.id !== id)
    setPeople(left)
    setPlaces((l) => l.filter((p) => p.person !== id))
    if (active === id) setActive(left[0]!.id)
    focusSoon(list.current, 'input[type=text]', Math.min(i, left.length - 1))
  }
  function addPlace(page: number, kind: PlaceKind) {
    const id = nextId.current++
    const shift = (places.length % 6) * 0.03
    const { w, h } = SIZES[kind]
    setPlaces((l) => [...l, { id, person: active, page, kind, x: (1 - w) / 2 + shift, y: 0.6 + shift, w, h }])
    setSelected(id)
  }
  const current = places.find((p) => p.id === selected)

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-[10px] border border-rule bg-sheet p-4">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t('Who has to sign, in this order')}</legend>
          <ul ref={list} className="space-y-2">
            {people.map((p, i) => (
              <li key={p.id} className="flex items-center gap-2">
                <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ background: colourOf(p.id) }} />
                <input
                  type="text"
                  aria-label={t('Name of person {n}', { n: i + 1 })}
                  placeholder={t('Person {n}', { n: i + 1 })}
                  maxLength={MAX_NAME}
                  autoComplete="off"
                  value={p.name}
                  onFocus={() => setActive(p.id)}
                  onChange={(e) => setPeople((l) => l.map((o) => (o.id === p.id ? { ...o, name: e.target.value } : o)))}
                  className={field}
                />
                {people.length > 1 && (
                  <button type="button" aria-label={t('Remove {name}', { name: nameOf(p.id) })} onClick={() => removePerson(p.id, i)} className="p-1 text-ink-2 hover:text-danger">
                    <X aria-hidden size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {people.length < MAX_SIGNERS && (
            <button
              type="button"
              onClick={() => {
                const id = nextId.current++
                setPeople((l) => [...l, { id, name: '' }])
                setActive(id)
                focusSoon(list.current, 'input[type=text]', people.length)
              }}
              className="mt-2 flex items-center gap-1 text-sm text-ink-2 hover:text-ink"
            >
              <Plus aria-hidden size={14} /> {t('Add a person')}
            </button>
          )}
        </fieldset>
        <div>
          <label htmlFor="sign-message" className="mb-1 block text-sm font-medium">{t('Message (optional)')}</label>
          <textarea id="sign-message" rows={2} maxLength={MAX_MESSAGE} value={message} onChange={(e) => setMessage(e.target.value)} className={field} />
        </div>
        <p className="text-xs text-ink-2">
          {t('Names, message and places are stored in the file until everyone has signed. Nothing is sent from here: you pass the file on yourself.')}
        </p>
      </div>
      <PageStage
        file={file}
        onLocked={onLocked}
        toolbar={({ page }) => (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex min-w-0 items-center gap-2">
              {t('Place for')}
              <select value={active} onChange={(e) => setActive(Number(e.target.value))} className="min-w-0 max-w-48 rounded-md border border-rule bg-paper px-2 py-1">
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{nameOf(p.id)}</option>
                ))}
              </select>
            </label>
            {KINDS.map((k) => (
              <button key={k.kind} type="button" disabled={places.length >= 200} onClick={() => addPlace(page, k.kind)} className="flex items-center gap-1.5 rounded-full border border-rule px-3 py-1.5 hover:border-ink-2 disabled:opacity-40">
                <Plus aria-hidden size={14} /> {t(k.label)}
              </button>
            ))}
            {current?.page === page && (
              <>
                <Nudge box={current} onChange={(b) => change(current.id, b)} />
                <button type="button" onClick={() => removePlace(current.id)} className="text-danger">{t('Remove')}</button>
              </>
            )}
          </div>
        )}
      >
        {({ page }) => (
          <div ref={stage} data-stage tabIndex={-1} className="absolute inset-0" onPointerDown={() => setSelected(null)}>
            {places.filter((p) => p.page === page).map((p) => (
              <Movable
                key={p.id}
                box={p}
                label={`${nameOf(p.person)}: ${t(PLACE_LABELS[p.kind])}`}
                selected={p.id === selected}
                onSelect={() => setSelected(p.id)}
                onChange={(b) => change(p.id, b)}
                onDelete={() => removePlace(p.id)}
              >
                <span
                  aria-hidden
                  className="absolute inset-0 flex items-center overflow-hidden whitespace-nowrap rounded border-2 bg-white/80 px-1 text-xs font-medium"
                  style={{ borderColor: colourOf(p.person), color: colourOf(p.person) }}
                >
                  {nameOf(p.person)}: {t(PLACE_LABELS[p.kind])}
                </span>
              </Movable>
            ))}
          </div>
        )}
      </PageStage>
    </div>
  )
}
