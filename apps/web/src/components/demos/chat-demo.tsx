'use client'

import { FileText } from 'lucide-react'
import { useT } from '@/i18n'
import { Stage } from './stage'

/** Widths of the text lines on the page; `hit` is the line that answers question 0 or 1. */
const PAGE: { w: number; hit?: number }[] = [
  { w: 96 }, { w: 100 }, { w: 62 }, { w: 0 }, { w: 88, hit: 0 }, { w: 98 }, { w: 45 }, { w: 0 }, { w: 100 }, { w: 93, hit: 1 }, { w: 70 },
]

/** Two questions to a lease. What the page does without a server model: it finds passages, it writes nothing itself. */
export function ChatDemo({ className = '' }: { className?: string }) {
  const { t: tr } = useT()
  const turns = [
    { question: tr('When is the rent due?'), passage: tr('Rent is due on the 5th of every month.'), page: 3 },
    { question: tr('Can I keep a pet?'), passage: tr('Pets are allowed with written permission from the owner.'), page: 7 },
  ]
  return (
    <Stage times={[900, 1700, 3200, 1700, 3600]} className={`panel overflow-hidden ${className}`}>
      {(step) => {
        const n = step > 2 ? 1 : 0
        const found = step === 2 || step === 4
        const turn = turns[n]!
        return (
          <div className="grid h-full min-h-80 grid-cols-[2fr_3fr]">
            <div className="flex flex-col gap-3 bg-stock/60 p-4 sm:p-6">
              <span className="flex items-center gap-1.5 text-xs font-medium"><FileText size={14} className="shrink-0 text-stock-ink" /> {'lease.pdf'}</span>
              <div className="relative flex-1 rounded-xl bg-sheet p-3 shadow-sheet sm:p-5">
                <div className="space-y-2.5">
                  {PAGE.map((l, i) => {
                    const lit = found && l.hit === n
                    return (
                      <div
                        key={i}
                        className={`rounded-full transition-all duration-500 ease-settle ${lit ? '-mx-1.5 h-3.5 bg-[#ffcf4a]' : 'h-1.5 bg-rule'}`}
                        style={{ width: `${l.w}%`, visibility: l.w ? undefined : 'hidden' }}
                      />
                    )
                  })}
                </div>
                <span key={n} className="absolute bottom-2 right-3 text-xs text-ink-2">{tr('p. {n}', { n: turn.page })}</span>
              </div>
            </div>
            <div className="flex flex-col justify-end gap-3 p-4 pb-14 text-sm sm:p-6 sm:pb-14 sm:text-base">
              {step > 0 && (
                <p key={`q${n}`} className="animate-settle ml-auto rounded-3xl rounded-br-md bg-accent px-4 py-2.5 text-on-accent">
                  <span className="type-in inline-block">{turn.question}</span>
                </p>
              )}
              {found ? (
                <div key={`a${n}`} className="animate-settle space-y-2">
                  <p className="text-sm text-ink-2">{tr('These passages match best:')}</p>
                  <p className="rounded-2xl border border-rule p-3 leading-relaxed">
                    <span className="mr-2 rounded-md bg-stock px-2 py-0.5 text-xs font-medium text-stock-ink">{tr('p. {n}', { n: turn.page })}</span>
                    {turn.passage}
                  </p>
                </div>
              ) : (
                <div className={`flex h-8 items-center gap-1.5 ${step === 0 ? 'opacity-0' : ''}`}>
                  {[0, 1, 2].map((i) => <span key={i} className="dot h-2 w-2 rounded-full bg-stock-ink" style={{ animationDelay: `${i * 150}ms` }} />)}
                </div>
              )}
            </div>
          </div>
        )
      }}
    </Stage>
  )
}
