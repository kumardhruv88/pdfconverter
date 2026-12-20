import Link from 'next/link'
import { site } from '@/lib/site'

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-rule">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-5 py-8 text-sm text-ink-2">
        <span className="font-display text-lg text-ink">{site.name}</span>
        <span>Free and open source. Client-side tools never upload your files.</span>
        <nav aria-label="Footer" className="ml-auto flex gap-5">
          <Link href="/privacy/">Privacy</Link>
          <Link href="/licenses/">Licenses</Link>
          <a href={site.sourceUrl}>Source code</a>
        </nav>
      </div>
    </footer>
  )
}
