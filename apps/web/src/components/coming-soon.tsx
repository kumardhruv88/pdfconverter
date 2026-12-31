import Link from 'next/link'
import { T } from '@/i18n'

export function ComingSoon({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="max-w-2xl space-y-5 pt-16">
      <h1 className="font-display text-5xl leading-none sm:text-6xl"><T>{title}</T></h1>
      <div className="space-y-3 text-lg text-ink-2">{children}</div>
      <Link href="/" className="inline-block rounded-full border border-rule px-4 py-2 hover:border-ink-2">
        <T>Back to the desk</T>
      </Link>
    </div>
  )
}
