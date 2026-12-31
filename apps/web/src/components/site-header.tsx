'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LanguagePicker, T, useT } from '@/i18n'
import { site } from '@/lib/site'
import { QuickSearch } from './quick-search'

const nav = [
  { href: '/tools/', label: 'Tools' },
  { href: '/images/', label: 'Images' },
  { href: '/workflows/', label: 'Workflows' },
  { href: '/chat/', label: 'Chat' },
]

/** Three sheets fanned out, as on the home page. */
export function Logo() {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="h-8 w-8">
      <rect x="9" y="5" width="14" height="20" rx="3" fill="#ffcf4a" transform="rotate(-20 16 28)" />
      <rect x="9" y="5" width="14" height="20" rx="3" fill="#ff9db3" transform="rotate(20 16 28)" />
      <rect x="9" y="4" width="14" height="22" rx="3" fill="#2f49f5" />
      <path d="M12.5 10.5h7M12.5 14.5h7M12.5 18.5h4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export function SiteHeader() {
  const { t: tr } = useT()
  const path = usePathname()
  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-sheet/85 backdrop-blur-lg">
      <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2 sm:gap-x-8 sm:px-8">
        <Link href="/" className="flex items-center gap-2 font-display text-2xl leading-none">
          <Logo /> {site.name}
        </Link>
        <nav aria-label={tr('Main')} className="flex gap-1 font-medium max-sm:order-last max-sm:w-full">
          {nav.map((n) => {
            const on = path.startsWith(n.href.slice(0, -1))
            return (
              <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className={`rounded-full px-3 py-1.5 sm:px-3.5 ${on ? 'bg-stock text-accent' : 'text-ink-2 hover:bg-paper hover:text-ink'}`}>
                <T>{n.label}</T>
              </Link>
            )
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <QuickSearch />
          <LanguagePicker />
          <a href={site.sourceUrl} className="hidden rounded-full px-3 py-1.5 text-sm font-medium text-ink-2 hover:bg-paper hover:text-ink lg:block">
            <T>Source code</T>
          </a>
        </div>
      </div>
    </header>
  )
}
