'use client'

import { useT } from '@/i18n'
import { getTool } from '@/lib/tools'
import { ToolIcon } from '../tool-icon'
import { Ink, Lines, Stage } from './stage'

const SHEETS = [
  { stock: 'organize', apart: 'translate(-92%, 8%) rotate(-13deg)', together: 'translate(-5%, 3%) rotate(-3deg)' },
  { stock: 'edit', apart: 'translate(92%, 8%) rotate(13deg)', together: 'translate(5%, 3%) rotate(3deg)' },
]
/** Which step belongs to which tool. */
const TOOLS = [{ id: 'merge', from: 0 }, { id: 'sign', from: 2 }, { id: 'compress', from: 3 }]

/** Three documents become one, get signed, and shrink. */
export function HeroDemo() {
  const { t: tr } = useT()
  return (
    <Stage times={[1300, 1500, 2000, 2400]} className="h-[23rem] overflow-hidden rounded-[2rem] bg-stock sm:h-[26rem]">
      {(step) => {
        const active = TOOLS.findLast((t) => step >= t.from)!.id
        return (
          <div className="flex h-full flex-col">
            <div className="grid flex-1 place-items-center">
              <div className={`relative h-52 w-40 transition-transform duration-700 ease-settle sm:h-60 sm:w-[11.5rem] ${step === 3 ? 'scale-[0.8]' : ''}`}>
                {SHEETS.map((s) => (
                  <div
                    key={s.stock}
                    data-stock={s.stock}
                    className="absolute inset-0 rounded-2xl bg-stock p-4 shadow-lift transition-transform duration-700 ease-settle"
                    style={{ transform: step === 0 ? s.apart : s.together }}
                  >
                    <div className="h-3 w-1/2 rounded-full bg-stock-ink/30" />
                  </div>
                ))}
                <div className="absolute inset-0 flex flex-col rounded-2xl bg-sheet p-5 shadow-lift">
                  <div className="mb-4 h-3 w-3/5 rounded-full bg-accent" />
                  <Lines widths={[100, 92, 97, 60]} />
                  <Lines widths={[95, 100, 45]} className="mt-4" />
                  <div className="mt-auto border-b-2 border-dashed border-rule"><Ink on={step >= 2} className="h-9 w-24" /></div>
                </div>
                <span
                  data-stock="optimize"
                  className={`absolute -right-14 top-6 rounded-full bg-stock px-4 py-2 font-display text-xl text-stock-ink shadow-lift transition duration-500 ease-settle ${step === 3 ? 'scale-125 opacity-100' : 'scale-75 opacity-0'}`}
                >
                  {'38 → 6 MB'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-2 px-12 pb-5">
              {TOOLS.map(({ id }) => (
                <span
                  key={id}
                  data-stock={getTool(id)!.category}
                  className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition duration-500 ${id === active ? 'bg-stock text-stock-ink shadow-sheet' : 'bg-sheet/60 text-ink-2'}`}
                >
                  <ToolIcon id={id} size={16} /> {tr(getTool(id)!.name)}
                </span>
              ))}
            </div>
          </div>
        )
      }}
    </Stage>
  )
}
