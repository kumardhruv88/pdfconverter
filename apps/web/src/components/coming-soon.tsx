import Link from 'next/link'

export function ComingSoon({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="max-w-2xl space-y-5 pt-16">
      <h1 className="font-display text-5xl tracking-tight">{title}</h1>
      <div className="space-y-3 text-lg text-ink-2">{children}</div>
      <Link href="/" className="inline-block rounded-full border border-rule px-4 py-2 hover:border-ink-2">
        Back to the desk
      </Link>
    </div>
  )
}
