import Link from 'next/link'
import { site } from '@/lib/site'

const nav = [
  { href: '/tools/', label: 'Tools' },
  { href: '/workflows/', label: 'Workflows' },
  { href: '/chat/', label: 'Chat' },
]

export function SiteHeader() {
  return (
    <header className="border-b border-rule">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-8 px-5">
        <Link href="/" className="font-display text-2xl leading-none tracking-tight">
          {site.name}
        </Link>
        <nav aria-label="Main" className="flex gap-6 text-sm text-ink-2">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="hover:text-ink">
              {n.label}
            </Link>
          ))}
        </nav>
        <a
          href={site.sourceUrl}
          className="ml-auto rounded-full border border-rule px-3 py-1 font-mono text-xs text-ink-2 hover:text-ink"
        >
          Source
        </a>
      </div>
    </header>
  )
}
