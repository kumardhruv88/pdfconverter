'use client'

import Link from 'next/link'
import { T, useT } from '@/i18n'
import { site } from '@/lib/site'

export function SiteFooter() {
  const { t: tr } = useT()
  return (
    <footer className="mt-24 border-t border-rule">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-5 py-8 text-sm text-ink-2">
        <span className="font-display text-lg text-ink">{site.name}</span>
        <span><T>Free and open source. Client-side tools never upload your files.</T></span>
        <nav aria-label={tr('Footer')} className="ml-auto flex gap-5">
          <Link href="/privacy/"><T>Privacy</T></Link>
          <Link href="/licenses/"><T>Licenses</T></Link>
          <a href={site.sourceUrl}><T>Source code</T></a>
        </nav>
      </div>
    </footer>
  )
}
