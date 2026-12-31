'use client'

import Link from 'next/link'
import { T, useT } from '@/i18n'
import { site } from '@/lib/site'
import { Logo } from './site-header'

export function SiteFooter() {
  const { t: tr } = useT()
  return (
    <footer className="mt-24 border-t border-rule bg-sheet">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-4 px-5 py-10 text-ink-2 sm:px-8">
        <span className="flex items-center gap-2 font-display text-2xl text-ink"><Logo /> {site.name}</span>
        <span className="text-sm"><T>Free and open source. Client-side tools never upload your files.</T></span>
        <nav aria-label={tr('Footer')} className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium md:ml-auto">
          <Link href="/privacy/" className="hover:text-accent"><T>Privacy</T></Link>
          <Link href="/licenses/" className="hover:text-accent"><T>Licenses</T></Link>
          <a href={site.sourceUrl} className="hover:text-accent"><T>Source code</T></a>
        </nav>
      </div>
    </footer>
  )
}
