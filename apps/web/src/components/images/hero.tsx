'use client'

import type { PointerEvent } from 'react'
import { T } from '@/i18n'
import { Desk } from '../desk'
import { Balloon, Scenery } from './art'

const LAYER = 'absolute -inset-x-10 -inset-y-6 h-[calc(100%+3rem)] w-[calc(100%+5rem)]'

/** A landscape with depth: its layers move apart with the pointer and while scrolling. */
export function ImageHero() {
  const look = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--mx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3))
    e.currentTarget.style.setProperty('--my', ((e.clientY - r.top) / r.height - 0.5).toFixed(3))
  }
  return (
    <section onPointerMove={look} className="depth relative isolate min-h-[38rem] overflow-hidden rounded-[2rem] shadow-sheet">
      <div aria-hidden className="absolute inset-0 -z-10">
        <Scenery layer="sky" className={LAYER} />
        <div className="depth-1 absolute inset-0"><Scenery layer="far" className={LAYER} /></div>
        <div className="depth-balloon absolute right-[9%] top-[7%] h-[56%] max-md:right-2 max-md:h-[30%]"><Balloon className="h-full" /></div>
        <div className="depth-small absolute right-[38%] top-[12%] h-[17%] max-md:hidden"><Balloon className="h-full" /></div>
        <div className="depth-2 absolute inset-0"><Scenery layer="near" className={LAYER} /></div>
      </div>
      <div className="flex min-h-[38rem] max-w-2xl flex-col justify-between gap-10 p-6 sm:p-10 lg:p-12">
        <div>
          <h1 className="font-display text-5xl leading-none sm:text-6xl xl:text-7xl"><T>Image tools</T></h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed">
            <T>Shrink, crop, retouch and cut out pictures. All but one of these tools work on your device, so your photos stay with you.</T>
          </p>
        </div>
        <Desk />
      </div>
    </section>
  )
}
