'use client'

import { Check } from 'lucide-react'
import { useT } from '@/i18n'
import { Ink, Lines, Stage } from './stage'

const PEOPLE = ['Asha', 'Ravi']

/** One file goes from person to person. */
export function SignDemo({ className = '' }: { className?: string }) {
  const { t: tr } = useT()
  return (
    <Stage times={[1000, 2000, 2000, 2400]} className={`panel overflow-hidden ${className}`}>
      {(step) => (
        <div className="grid h-80 place-items-center bg-stock/40">
          <div className="relative w-60 rounded-2xl bg-sheet p-6 shadow-lift sm:w-72">
            <div className="mb-4 h-3 w-1/2 rounded-full bg-accent" />
            <Lines widths={[100, 94, 98, 70]} />
            <div className="mt-6 grid grid-cols-2 gap-3">
              {PEOPLE.map((name, i) => {
                const signed = step > i
                const next = step === i
                return (
                  <div key={name}>
                    <div className={`grid h-14 place-items-center rounded-lg border-2 border-dashed text-xs font-medium transition duration-500 ${signed ? 'border-transparent' : next ? 'border-stock-ink bg-stock text-stock-ink' : 'border-rule text-ink-2'}`}>
                      {signed ? <Ink on={signed} className="ink-in h-11 w-24" /> : tr('Sign here')}
                    </div>
                    <p className="mt-1 flex items-center gap-1 border-t border-rule pt-1 text-xs">
                      {name} {signed && <Check size={13} strokeWidth={3} className="animate-settle text-ok" />}
                    </p>
                  </div>
                )
              })}
            </div>
            <span className={`absolute -right-4 -top-4 grid h-12 w-12 place-items-center rounded-full bg-ok text-on-accent shadow-lift transition duration-500 ease-settle ${step === 3 ? 'scale-100' : 'scale-0'}`}>
              <Check size={26} strokeWidth={3} />
            </span>
          </div>
        </div>
      )}
    </Stage>
  )
}
