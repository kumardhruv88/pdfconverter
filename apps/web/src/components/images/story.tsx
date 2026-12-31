'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { getTool, toolHref } from '@/lib/tools'
import { ToolIcon } from '../tool-icon'
import { Balloon, Scenery } from './art'

const STEPS = ['crop-image', 'edit-image', 'remove-background', 'meme', 'compress-image']
const part = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)))
const FILL = 'absolute inset-0 h-full w-full'

/** The picture stays in view and scrolling works on it: every tool takes over where the one before stopped. */
export function ImageStory() {
  const { t } = useT()
  const section = useRef<HTMLElement>(null)
  const [at, setAt] = useState(0) // 0 … number of steps

  useEffect(() => {
    let frame = 0
    const read = () => {
      frame = 0
      const r = section.current?.getBoundingClientRect()
      if (r) setAt(part(-r.top, 0, r.height - window.innerHeight) * STEPS.length)
    }
    const onScroll = () => (frame ||= requestAnimationFrame(read))
    read()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  const active = Math.min(STEPS.length - 1, Math.floor(at))
  const close = part(at, 0.1, 0.6) // the crop frame closes in …
  const cropped = part(at, 0.65, 0.95) // … and the picture fills the space
  const vivid = part(at, 1.1, 1.85)
  const cut = part(at, 2.1, 2.85)
  const words = part(at, 3.1, 3.6)
  const small = part(at, 4.1, 4.85)
  const zoom = `scale(${1 + cropped * 0.45})`

  return (
    <section ref={section} aria-label={t('One picture, five tools')} className="relative" style={{ height: `${STEPS.length * 80 + 60}vh` }}>
      <div className="sticky top-16 flex min-h-[calc(100dvh-4rem)] flex-col justify-center gap-6 py-6">
        <h2 className="font-display text-3xl leading-none sm:text-5xl">{t('One picture, five tools')}</h2>
        <div className="grid items-center gap-x-12 gap-y-6 lg:grid-cols-[2fr_3fr]">
          <ol className="relative space-y-1 max-lg:order-last lg:pl-6">
            <li aria-hidden className="absolute inset-y-2 left-0 w-1 overflow-hidden rounded-full bg-rule max-lg:hidden">
              <span className="block w-full rounded-full bg-accent" style={{ height: `${(at / STEPS.length) * 100}%` }} />
            </li>
            {STEPS.map((id, i) => {
              const tool = getTool(id)!
              const on = i === active
              return (
                <li key={id} className={on ? '' : 'max-lg:sr-only'}>
                  <Link href={toolHref(id)} className={`flex gap-4 rounded-2xl p-3 transition duration-300 ${on ? 'bg-sheet shadow-sheet' : 'hover:bg-sheet/70'}`}>
                    <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl transition duration-300 ${on ? 'bg-stock-ink text-sheet' : 'bg-stock text-stock-ink'}`}><ToolIcon id={id} size={22} /></span>
                    <span className="self-center">
                      <span className="block font-display text-xl leading-tight">{t(tool.name)}</span>
                      <span className={`grid transition-[grid-template-rows] duration-300 ease-settle ${on ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                        <span className="overflow-hidden leading-snug text-ink-2">{t(tool.summary)}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ol>

          <div aria-hidden className="relative grid place-items-center">
            <div
              className="checks relative aspect-[4/3] max-h-[58vh] w-full overflow-hidden rounded-[1.75rem] shadow-lift"
              style={{ transform: `scale(${1 - small * 0.45}) rotate(${small * -4}deg)` }}
            >
              {/* the background leaves through a shrinking circle around the balloon */}
              <div className={FILL} style={{ clipPath: `circle(${(1 - cut) * 85}% at 50% 45%)` }}>
                <div className={FILL} style={{ transform: zoom }}>
                  <Scenery className={`${FILL} brightness-90 contrast-75 saturate-[.3]`} />
                  <div className={FILL} style={{ clipPath: `inset(0 ${(1 - vivid) * 100}% 0 0)` }}><Scenery className={`${FILL} contrast-110 saturate-150`} /></div>
                </div>
              </div>
              <div data-stock="edit" className={`${FILL} bg-stock`} style={{ opacity: words }} />
              <div className={`${FILL} grid place-items-center`} style={{ transform: zoom }}>
                <Balloon className="h-[52%]" style={{ transform: `translateY(${-6 - cut * 4}%) scale(${1 + cut * 0.15 - words * 0.2})`, filter: `saturate(${0.45 + vivid * 0.75})` }} />
              </div>
              {vivid > 0 && vivid < 1 && <span className="absolute inset-y-0 w-1 bg-sheet shadow-lift" style={{ left: `${vivid * 100}%` }} />}
              <span className="absolute border-2 border-sheet shadow-[0_0_0_2000px_rgb(26_33_81/0.5)]" style={{ inset: `${close * 15}%`, opacity: close ? 1 - cropped : 0 }} />
              <p className="absolute inset-x-0 top-[5%] text-center font-[Impact,sans-serif] text-[clamp(1.75rem,4.5vw,3.75rem)] uppercase leading-none text-white [text-shadow:0_0_6px_#000,0_3px_4px_#000]" style={{ opacity: words, transform: `translateY(${(1 - words) * -60}%)` }}>
                {t('Monday, 9 am')}
              </p>
            </div>
            <span className="absolute bottom-2 right-2 rounded-full bg-sheet px-5 py-2 font-display text-2xl tabular-nums text-stock-ink shadow-lift" style={{ opacity: part(small, 0, 0.2) }}>
              {`${(4.2 - small * 3.3).toFixed(1)} MB`}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
