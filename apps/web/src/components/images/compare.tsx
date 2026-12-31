'use client'

import { ChevronsLeftRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useT } from '@/i18n'
import { getTool } from '@/lib/tools'
import { ToolIcon } from '../tool-icon'
import { Balloon, Person, Scenery } from './art'

const FILL = 'absolute inset-0 h-full w-full'
const balloon = (className = '') => <Balloon className={`absolute left-1/2 top-[10%] h-[68%] -translate-x-1/2 ${className}`} />

const PAIRS: { id: string; before: ReactNode; after: ReactNode }[] = [
  { id: 'edit-image', before: <div className={`${FILL} brightness-90 contrast-75 saturate-[.25]`}><Scenery className={FILL} />{balloon()}</div>, after: <div className={`${FILL} contrast-110 saturate-150`}><Scenery className={FILL} />{balloon()}</div> },
  { id: 'upscale-image', before: <div className={`${FILL} scale-105 blur-[7px]`}><Scenery className={FILL} />{balloon()}</div>, after: <div className={`${FILL} scale-105`}><Scenery className={FILL} />{balloon()}</div> },
  { id: 'remove-background', before: <div className={FILL}><Scenery className={FILL} />{balloon()}</div>, after: <div className={`${FILL} checks`}>{balloon()}</div> },
  {
    id: 'blur-faces',
    before: <div className={FILL}><Scenery className={FILL} /><Person className={FILL} /></div>,
    after: <div className={FILL}><Scenery className={FILL} /><Person className={FILL} /><span className="absolute left-1/2 top-[8%] h-[58%] w-[24%] -translate-x-1/2 rounded-full backdrop-blur-xl" /></div>,
  },
]

/** A handle to pull over the picture: before on the left, after on the right. */
export function Compare() {
  const { t } = useT()
  const [n, setN] = useState(0)
  const [at, setAt] = useState(50)
  const pair = PAIRS[n]!
  return (
    <section className="reveal space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 className="font-display text-3xl leading-none sm:text-5xl">{t('Pull to see the difference')}</h2>
        <div role="group" aria-label={t('Image tools')} className="flex flex-wrap gap-2">
          {PAIRS.map((p, i) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={i === n}
              onClick={() => { setN(i); setAt(50) }}
              className={`press flex items-center gap-2 rounded-full px-4 py-2 font-medium ${i === n ? 'bg-stock-ink text-sheet' : 'bg-stock text-stock-ink hover:shadow-sheet'}`}
            >
              <ToolIcon id={p.id} size={16} /> {t(getTool(p.id)!.name)}
            </button>
          ))}
        </div>
      </div>
      <div className="relative h-72 touch-pan-y select-none overflow-hidden rounded-[2rem] shadow-lift sm:h-[28rem]">
        <div aria-hidden key={pair.id} className="animate-settle absolute inset-0">
          {pair.after}
          <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>{pair.before}</div>
          <span className="absolute left-4 top-4 rounded-full bg-sheet/90 px-3 py-1 text-sm font-medium">{t('Before')}</span>
          <span className="absolute right-4 top-4 rounded-full bg-sheet/90 px-3 py-1 text-sm font-medium">{t('After')}</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={at}
          data-bare
          aria-label={t('Compare before and after')}
          onChange={(e) => setAt(Number(e.target.value))}
          className="peer absolute inset-0 z-10 h-full w-full cursor-ew-resize opacity-0"
        />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-sheet shadow-lift" style={{ left: `${at}%` }}>
          <span className="absolute left-1/2 top-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-sheet text-accent shadow-lift"><ChevronsLeftRight size={22} /></span>
        </span>
      </div>
    </section>
  )
}
