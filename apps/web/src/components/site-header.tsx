'use client'

import Link from 'next/link'
import { LanguagePicker, T, useT } from '@/i18n'
import { site } from '@/lib/site'

const nav = [
  { href: '/tools/', label: 'Tools' },
  { href: '/workflows/', label: 'Workflows' },
  { href: '/chat/', label: 'Chat' },
]

export function SiteHeader() {
  const { t: tr } = useT()
  return (
    <header className="border-b border-rule">
      <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2 sm:gap-x-8">
        <Link href="/" className="font-display text-2xl leading-none tracking-tight">
          {site.name}
        </Link>
        <nav aria-label={tr('Main')} className="flex gap-4 text-sm sm:gap-6 text-ink-2">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="hover:text-ink">
              <T>{n.label}</T>
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
        <LanguagePicker />
        <a
          href={site.sourceUrl}
          className="hidden rounded-full border border-rule px-3 py-1 font-mono text-xs text-ink-2 hover:text-ink sm:block"
        >
          <T>Source</T>
        </a>
        </div>
      </div>
    </header>
  )
}
