import type { ReactNode } from 'react'
import { T } from '@/i18n'

/** Title of a page on the paper stock of its tool family. */
export function PageHeader({ title, summary, icon, stock }: { title: string; summary?: string; icon?: ReactNode; stock?: string }) {
  return (
    <header data-stock={stock} className="folded flex flex-wrap items-center gap-x-6 gap-y-4 px-6 py-8 pr-14 [--fold-size:3.5rem] sm:px-10 sm:py-10">
      {icon && <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-sheet text-stock-ink shadow-sheet">{icon}</span>}
      <div className="min-w-0 flex-1 basis-60">
        <h1 className="break-words font-display text-4xl leading-none sm:text-5xl"><T>{title}</T></h1>
        {summary && <p className="mt-3 max-w-2xl text-lg leading-snug"><T>{summary}</T></p>}
      </div>
    </header>
  )
}
