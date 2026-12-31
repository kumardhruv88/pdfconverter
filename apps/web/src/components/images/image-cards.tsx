'use client'

import Link from 'next/link'
import type { CSSProperties, PointerEvent } from 'react'
import { useT } from '@/i18n'
import { getTool, toolHref, toolStatus } from '@/lib/tools'
import { ToolIcon } from '../tool-icon'
import { ImageArt } from './art'

/** In rows of four; `wide` cards take two places. */
const CARDS: { id: string; wide?: boolean }[] = [
  { id: 'remove-background', wide: true }, { id: 'blur-faces' }, { id: 'upscale-image' },
  { id: 'compress-image' }, { id: 'resize-image' }, { id: 'edit-image', wide: true },
  { id: 'crop-image' }, { id: 'image-to-jpg' }, { id: 'jpg-to-image' }, { id: 'watermark-image' },
  { id: 'meme', wide: true }, { id: 'rotate-image' }, { id: 'html-to-image' },
]

/** The card leans towards the pointer, like a sheet held in the hand. */
function lean(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 12}deg`)
  e.currentTarget.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 10}deg`)
}
function settle(e: PointerEvent<HTMLElement>) {
  e.currentTarget.style.removeProperty('--ry')
  e.currentTarget.style.removeProperty('--rx')
}

/** Every image tool with a drawn example. */
export function ImageCards() {
  const { t } = useT()
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {CARDS.map(({ id, wide }, i) => {
        const x = getTool(id)!
        return (
          <li
            key={id}
            className={`reveal ${wide ? 'sm:col-span-2' : ''}`}
            style={{ '--late': `${(i % 4) * 3}%`, '--from-x': `${(i % 4) * 2 - 3}rem`, '--from-turn': `${(i % 4) * 2 - 3}deg` } as CSSProperties}
          >
            <Link href={toolHref(id)} onPointerMove={lean} onPointerLeave={settle} className="lean panel group flex h-full flex-col overflow-hidden hover:shadow-lift">
              <div aria-hidden className="relative h-48 shrink-0 overflow-hidden bg-stock"><ImageArt id={id} /></div>
              <div className="flex-1 p-5">
                <span className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stock text-stock-ink transition-colors duration-300 group-hover:bg-stock-ink group-hover:text-sheet"><ToolIcon id={id} /></span>
                  <span className="font-display text-xl leading-tight">{t(x.name)}</span>
                </span>
                <span className="mt-3 block leading-snug text-ink-2">{t(x.summary)}</span>
                {toolStatus(x) === 'needs-server' && <span className="mt-2 block text-sm text-stock-ink">{t('Needs the Quire server')}</span>}
              </div>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
