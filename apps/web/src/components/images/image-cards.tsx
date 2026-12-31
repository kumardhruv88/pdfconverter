'use client'

import Link from 'next/link'
import { useT } from '@/i18n'
import { toolHref, tools, toolStatus } from '@/lib/tools'
import { ToolIcon } from '../tool-icon'
import { ImageArt } from './art'

/** Every image tool with a drawn example. */
export function ImageCards() {
  const { t } = useT()
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {tools.filter((x) => x.category === 'images').map((x, i) => (
        <li key={x.id} className="reveal" style={{ '--late': `${(i % 3) * 5}%` } as React.CSSProperties}>
          <Link href={toolHref(x.id)} className="panel group flex h-full flex-col overflow-hidden hover:shadow-lift">
            <div aria-hidden className="relative h-44 overflow-hidden bg-stock">
              <ImageArt id={x.id} />
            </div>
            <div className="flex flex-1 gap-4 p-5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-stock text-stock-ink"><ToolIcon id={x.id} size={22} /></span>
              <span>
                <span className="block font-display text-2xl leading-tight">{t(x.name)}</span>
                <span className="mt-1.5 block leading-snug text-ink-2">{t(x.summary)}</span>
                {toolStatus(x) === 'needs-server' && <span className="mt-2 block text-sm text-stock-ink">{t('Needs the Quire server')}</span>}
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}
