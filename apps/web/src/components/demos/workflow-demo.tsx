'use client'

import { Check } from 'lucide-react'
import { useT } from '@/i18n'
import { getTool } from '@/lib/tools'
import { ToolIcon } from '../tool-icon'
import { Lines, Stage } from './stage'

const STEPS = ['merge', 'page-numbers', 'watermark']
/** Where the document is at each step, in percent of the width. */
const AT = [10, 30, 50, 70, 90]

/** A document travels through three tools, and every tool leaves its mark on it. */
export function WorkflowDemo({ className = '' }: { className?: string }) {
  const { t: tr } = useT()
  return (
    <Stage times={[1200, 1600, 1600, 1600, 2400]} className={`overflow-hidden rounded-[1.25rem] bg-stock/50 ${className}`}>
      {(step) => (
        <div className="relative h-80">
          <div className="absolute inset-x-[10%] top-14 h-1 rounded-full bg-sheet">
            <div className="h-full rounded-full bg-accent transition-[width] duration-700 ease-settle" style={{ width: `${step * 25}%` }} />
          </div>
          {STEPS.map((id, i) => {
            const done = step > i + 1
            const now = step === i + 1
            return (
              <div key={id} data-stock={getTool(id)!.category} className="absolute top-14 flex w-24 -translate-x-1/2 -translate-y-7 flex-col items-center gap-2 text-center" style={{ left: `${AT[i + 1]}%` }}>
                <span className={`grid h-14 w-14 place-items-center rounded-2xl shadow-sheet transition duration-500 ease-settle ${now ? 'scale-115 bg-stock-ink text-sheet' : 'bg-stock text-stock-ink'}`}>
                  {done ? <Check size={24} strokeWidth={2.5} /> : <ToolIcon id={id} size={24} />}
                </span>
                <span className="text-xs font-medium leading-tight sm:text-sm">{tr(getTool(id)!.name)}</span>
              </div>
            )
          })}
          <div className="absolute bottom-7 h-36 w-28 -translate-x-1/2 transition-[left] duration-700 ease-settle" style={{ left: `clamp(4.5rem, ${AT[step]}%, calc(100% - 4.5rem))` }}>
            {[-1, 1].map((side) => (
              <div
                key={side}
                className="absolute inset-0 rounded-xl border border-rule bg-sheet shadow-sheet transition-transform duration-500 ease-settle"
                style={{ transform: step === 0 ? `translateX(${side * 26}%) rotate(${side * 10}deg)` : `translate(${side * 2}%, 2%)` }}
              />
            ))}
            <div className="absolute inset-0 overflow-hidden rounded-xl bg-sheet p-3.5 shadow-lift">
              <div className="mb-3 h-2.5 w-3/5 rounded-full bg-accent" />
              <Lines widths={[100, 90, 96, 55]} />
              <span
                className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-45 text-sm font-bold tracking-wide text-danger/60 transition duration-500 ease-settle ${step >= 3 ? 'scale-100 opacity-100' : 'scale-150 opacity-0'}`}
              >
                {'CONFIDENTIAL'}
              </span>
              <span className={`absolute inset-x-0 bottom-2 text-center text-xs font-medium transition duration-500 ${step >= 2 ? 'opacity-100' : 'translate-y-3 opacity-0'}`}>1</span>
            </div>
            <span className={`absolute -right-3 -top-3 grid h-9 w-9 place-items-center rounded-full bg-ok text-on-accent shadow-lift transition duration-500 ease-settle ${step === 4 ? 'scale-100' : 'scale-0'}`}>
              <Check size={20} strokeWidth={3} />
            </span>
          </div>
        </div>
      )}
    </Stage>
  )
}
